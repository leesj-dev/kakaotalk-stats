import { isMedia, Kind, messageText, type Corpus } from "../parser";
import { DAY_MS, dayIndex, monthIndex, weekdayOf } from "./dates";
import { STOPWORDS, WORD_ENDINGS } from "./stopwords.ko";
import { normalizeForTokens, type Tokenizer } from "./tokenize";
import { peopleOf, type WordUse } from "./usage";
import type { View } from "./view";

/**
 * Words the room caught, and words it dropped.
 *
 * v2 looked for these among the 200 commonest nouns, comparing the first half
 * of the timeline with the second. That misses a craze four ways: the analyser
 * splits or discards most new words (갓생 came back as nothing at all), a craze
 * rarely outranks everyday nouns, one that rises and dies mid-timeline has equal
 * halves, and a word only one person repeats is not a craze.
 *
 * So the unit here is the written form rather than the noun, and the test is a
 * temporal scan: is there one stretch of time where this word was used far more
 * than the message volume accounts for, by more than one person?
 */

export type PeriodUnit = "week" | "month";

export interface Periods {
  unit: PeriodUnit;
  /** `month`: months since year 0. `week`: day index of the Monday. Gaps included. */
  keys: number[];
  /** text messages in each period, the denominator for every rate */
  messages: Uint32Array;
}

export interface BuzzWord extends WordUse {
  /** what every spelling of it shares, closed up */
  stem: string;
  /** offsets into `periods.keys`, inclusive */
  since: number;
  until: number;
  /** the written forms counted as this word, commonest first */
  spellings: Array<{ text: string; count: number }>;
  score: number;
}

export interface BuzzReport {
  /** null when the range is too short to have a before and an after */
  periods: Periods | null;
  /** still in use at the end of the range */
  current: BuzzWord[];
  /** came and went */
  past: BuzzWord[];
  /** ordinary dictionary nouns that spiked: a trip, an exam, a wedding */
  topics: BuzzWord[];
}

const MIN_SPAN_DAYS = 42;
const MONTHLY_FROM_DAYS = 400;
const MIN_COUNT = 8;
const MIN_DAYS = 3;
const MIN_RATIO = 4;
/** Log-likelihood ratio a stretch has to clear; about e⁻¹² by chance per word. */
const MIN_SCORE = 12;
/** A word used through more of the range than this has no "outside" to compare with. */
const MAX_COVERAGE = 0.85;
/** One person repeating a word all day counts this many times. */
const DAILY_CAP = 3;
/** Longer bodies are pasted notices and articles, not anyone's own words. */
const MAX_LENGTH = 300;

/** Whether message `i` is somebody's own words, the only place a craze can live. */
export function isOwnWords(corpus: Corpus, i: number): boolean {
  const kind = corpus.kind[i];
  return !isMedia(kind) && kind !== Kind.Link && corpus.textOff[i + 1] - corpus.textOff[i] <= MAX_LENGTH;
}
const LIST_N = 12;
/** Past this one person's share, a word is their habit rather than a craze. */
const MAX_SHARE = 0.8;

export function periodOf(unit: PeriodUnit, ts: number): number {
  if (unit === "month") return monthIndex(ts);
  const day = dayIndex(ts);
  return day - weekdayOf(day);
}

export function buildPeriods(view: View): Periods | null {
  const { idx, corpus } = view;
  if (idx.length === 0) return null;
  const from = corpus.ts[idx[0]];
  const to = corpus.ts[idx[idx.length - 1]];
  const span = dayIndex(to) - dayIndex(from) + 1;
  if (span < MIN_SPAN_DAYS) return null;

  const unit: PeriodUnit = span < MONTHLY_FROM_DAYS ? "week" : "month";
  const step = unit === "week" ? 7 : 1;
  const start = periodOf(unit, from);
  const keys: number[] = [];
  for (let k = start; k <= periodOf(unit, to); k += step) keys.push(k);

  const messages = new Uint32Array(keys.length);
  for (let k = 0; k < idx.length; k++) {
    if (!isOwnWords(corpus, idx[k])) continue;
    messages[(periodOf(unit, corpus.ts[idx[k]]) - start) / step]++;
  }
  return { unit, keys, messages };
}

// ---------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------

const LAUGHTER = /[ㅋㅎㅠㅜㅡ]+/g;
const CHUNK = /[\p{L}\p{N}]+/gu;
const NUMBERISH = /^\d+[가-힣]{0,2}$/;

/**
 * Every eojeol as written. `joined` when it follows the one before it directly:
 * the two closed up make `폼 미쳤다` and `폼미쳤다` one.
 */
export function eachWord(text: string, visit: (word: string, joined: boolean) => void): void {
  const body = normalizeForTokens(text, { keepJamo: true }).replace(LAUGHTER, " \n ");

  for (const line of body.split(/[\n.,!?~…;:()[\]"“”]+/)) {
    let joined = false;
    for (const [chunk] of line.matchAll(CHUNK)) {
      const word = chunk.toLowerCase();
      if (NUMBERISH.test(word)) {
        joined = false;
        continue;
      }
      visit(word, joined);
      joined = true;
    }
  }
}

/** The words of every message in a view that is somebody's own. */
export interface WordIndex {
  /** the messages, ascending */
  own: Uint32Array;
  /** `words` of `own[k]` are `start[k]` to `start[k + 1]` */
  start: Uint32Array;
  /** offsets into `vocabulary` */
  words: Uint32Array;
  joined: Uint8Array;
  vocabulary: string[];
}

function indexWords(view: View): WordIndex {
  const { idx, corpus } = view;
  const own = idx.filter((i) => isOwnWords(corpus, i));
  const start = new Uint32Array(own.length + 1);
  const words: number[] = [];
  const joined: number[] = [];
  const idOf = new Map<string, number>();
  for (let k = 0; k < own.length; k++) {
    eachWord(messageText(corpus, own[k]), (word, follows) => {
      let id = idOf.get(word);
      if (id === undefined) idOf.set(word, (id = idOf.size));
      words.push(id);
      joined.push(follows ? 1 : 0);
    });
    start[k + 1] = words.length;
  }
  return { own, start, words: Uint32Array.from(words), joined: Uint8Array.from(joined), vocabulary: [...idOf.keys()] };
}

/**
 * What was last worked out for a room. A report over the whole history asks
 * three times over: for the words to teach the analyser, for the crazes
 * themselves, and for who took a word up from whom.
 */
const latest = new WeakMap<Corpus, { idx: Uint32Array; words: WordIndex; crazes?: Crazes }>();

function workOf(view: View) {
  const { corpus, idx } = view;
  let work = latest.get(corpus);
  if (work === undefined || work.idx.length !== idx.length || !work.idx.every((i, k) => i === idx[k])) {
    work = { idx, words: indexWords(view) };
    latest.set(corpus, work);
  }
  return work;
}

export const wordIndexOf = (view: View): WordIndex => workOf(view).words;

/** One syllable or a stopword is too common to stand alone, but may open a phrase: `폼 미쳤다`. */
export const standsAlone = (word: string) => word.length > 1 && !STOPWORDS.has(word);

/** `럭키비키잖아` → `럭키비키`, trying the longest ending first. */
function stems(word: string): string[] {
  const out: string[] = [];
  for (const ending of WORD_ENDINGS) {
    if (word.length - ending.length >= 2 && word.endsWith(ending)) {
      out.push(word.slice(0, -ending.length));
    }
  }
  return out;
}

/**
 * Map every written form to the stem it inflects from.
 *
 * No dictionary knows these words, so the chat itself is the evidence: an
 * ending comes off only when what remains also stands alone somewhere, or takes
 * at least two different endings (킹받네, 킹받는다).
 */
function buildStems(forms: Map<string, number>): (word: string) => string {
  const endingsSeen = new Map<string, number>();
  const candidates = new Map<string, string[]>();
  for (const form of forms.keys()) {
    const found = stems(form);
    if (found.length === 0) continue;
    candidates.set(form, found);
    for (const stem of found) endingsSeen.set(stem, (endingsSeen.get(stem) ?? 0) + 1);
  }

  const memo = new Map<string, string>();
  const resolve = (word: string): string => {
    const known = memo.get(word);
    if (known !== undefined) return known;
    let out = word;
    for (const stem of candidates.get(word) ?? []) {
      if ((forms.get(stem) ?? 0) >= 2 || (endingsSeen.get(stem) ?? 0) >= 2) {
        out = resolve(stem);
        break;
      }
    }
    memo.set(word, out);
    return out;
  };
  return resolve;
}

// ---------------------------------------------------------------------------
// Scan
// ---------------------------------------------------------------------------

/**
 * Kulldorff's scan statistic: the contiguous stretch whose count is least
 * explained by its share of the messages. Working from message volume rather
 * than calendar time keeps a half-empty first or last period from looking like
 * a spike. Only stretches at least `minRatio` times as dense as the rest are
 * considered: the best-scoring one may be a wide, thin stretch around the spike.
 */
export function scan(
  counts: ArrayLike<number>,
  exposure: ArrayLike<number>,
  minRatio = 0,
): { since: number; until: number; count: number; score: number; ratio: number } | null {
  const n = counts.length;
  let total = 0;
  let volume = 0;
  for (let i = 0; i < n; i++) {
    total += counts[i];
    volume += exposure[i];
  }
  if (total === 0 || volume === 0) return null;

  let best: ReturnType<typeof scan> = null;
  for (let a = 0; a < n; a++) {
    if (counts[a] === 0) continue;
    let c = 0;
    let v = 0;
    for (let b = a; b < n; b++) {
      c += counts[b];
      v += exposure[b];
      if (v > volume * MAX_COVERAGE) break;
      if (counts[b] === 0) continue;

      const expected = (total * v) / volume;
      if (c <= expected) continue;
      const rest = total - c;
      const score =
        c * Math.log(c / expected) +
        (rest === 0 ? 0 : rest * Math.log(rest / (total - expected)));
      if (best === null || score > best.score) {
        // Half a use of smoothing: a word never seen outside is not infinitely bursty.
        const ratio = c / v / ((rest + 0.5) / (volume - v));
        if (ratio < minRatio) continue;
        best = { since: a, until: b, count: c, score, ratio };
      }
    }
  }
  return best;
}

interface Tally {
  /** per period, with one person's daily repeats capped; what the scan reads */
  counts: Uint32Array;
  /** per period, uncapped; what the reader sees */
  uses: number[];
  total: number;
  /** period × speaker, sparse */
  users: Map<number, Map<number, number>>;
  /** everyone who ever used it, uncapped, with the message they started at */
  people: Map<number, { count: number; at: number }>;
  /** distinct days per period */
  days: Uint16Array;
  lastDay: number;
  forms: Map<string, number>;
}

interface Crazes {
  periods: Periods | null;
  /** best first */
  words: BuzzWord[];
}

/** Every word that spiked, ordinary ones included. Needs no analyser. */
function findCrazes(view: View, index: WordIndex): Crazes {
  const periods = buildPeriods(view);
  if (periods === null) return { periods, words: [] };

  const { idx, corpus } = view;
  const { own, start, words, joined, vocabulary } = index;
  const P = periods.keys.length;
  const step = periods.unit === "week" ? 7 : 1;

  // ---- pass 1: which written forms exist ----
  const wordCounts = new Uint32Array(vocabulary.length);
  /** by `a + b` closed up, with the halves it was first seen as */
  const pairIds = new Map<string, number>();
  const pairs: Array<{ n: number; a: number; b: number }> = [];
  /** the pair each word closes */
  const pairAt = new Int32Array(words.length).fill(-1);
  for (let t = 0; t < words.length; t++) {
    const b = words[t];
    wordCounts[b]++;
    if (joined[t] === 0) continue;
    const a = words[t - 1];
    const key = vocabulary[a] + vocabulary[b];
    let id = pairIds.get(key);
    if (id === undefined) {
      pairIds.set(key, (id = pairs.length));
      pairs.push({ n: 0, a, b });
    }
    pairs[id].n++;
    pairAt[t] = id;
  }

  // A pair is a phrase only if one half is mostly said together with the other.
  const alone = vocabulary.map(standsAlone);
  const forms = new Map<string, number>();
  vocabulary.forEach((word, id) => {
    if (alone[id]) forms.set(word, wordCounts[id]);
  });
  const phrases = new Map<number, string>();
  for (const [key, id] of pairIds) {
    const { n, a, b } = pairs[id];
    if (n < 4) continue;
    if (n < Math.min(wordCounts[a], wordCounts[b]) * 0.5) continue;
    phrases.set(id, key);
    forms.set(key, (forms.get(key) ?? 0) + n);
  }
  const stemOf = buildStems(forms);

  // ---- pass 2: tally by stem, once per message ----
  const names = nameKeys(corpus.speakers);
  const stemTotals = new Map<string, number>();
  for (const [form, n] of forms) {
    const stem = stemOf(form);
    stemTotals.set(stem, (stemTotals.get(stem) ?? 0) + n);
  }
  /** the stem of a form, or null when it is too rare or a name */
  const countable = (form: string) => {
    const stem = stemOf(form);
    return (stemTotals.get(stem) ?? 0) < MIN_COUNT || names.has(stem) ? null : stem;
  };
  const wordStems = vocabulary.map((word, id) => (alone[id] ? countable(word) : null));
  const phraseStems = new Map([...phrases].map(([id, key]) => [id, countable(key)]));

  const tallies = new Map<string, Tally>();
  const daily = new Map<string, number>();
  let dailyDay = -1;

  for (let k = 0; k < own.length; k++) {
    const here = new Map<string, string>();
    for (let t = start[k]; t < start[k + 1]; t++) {
      const stem = wordStems[words[t]];
      if (stem !== null) here.set(stem, vocabulary[words[t]]);
    }
    for (let t = start[k]; t < start[k + 1]; t++) {
      const stem = pairAt[t] < 0 ? null : phraseStems.get(pairAt[t]);
      if (stem != null) here.set(stem, `${vocabulary[words[t - 1]]} ${vocabulary[words[t]]}`);
    }
    if (here.size === 0) continue;

    const i = own[k];
    const ts = corpus.ts[i];
    const day = dayIndex(ts);
    if (day !== dailyDay) {
      daily.clear();
      dailyDay = day;
    }
    const period = (periodOf(periods.unit, ts) - periods.keys[0]) / step;
    const speaker = corpus.speaker[i];

    for (const [stem, form] of here) {
      let t = tallies.get(stem);
      if (t === undefined) {
        t = {
          counts: new Uint32Array(P),
          uses: new Array<number>(P).fill(0),
          total: 0,
          users: new Map(),
          people: new Map(),
          days: new Uint16Array(P),
          lastDay: -1,
          forms: new Map(),
        };
        tallies.set(stem, t);
      }
      t.uses[period]++;
      t.forms.set(form, (t.forms.get(form) ?? 0) + 1);
      const person = t.people.get(speaker);
      if (person === undefined) t.people.set(speaker, { count: 1, at: i });
      else person.count++;

      const dailyKey = `${speaker} ${stem}`;
      const today = (daily.get(dailyKey) ?? 0) + 1;
      if (today > DAILY_CAP) continue;
      daily.set(dailyKey, today);
      t.counts[period]++;
      t.total++;
      if (t.lastDay !== day) {
        t.days[period]++;
        t.lastDay = day;
      }
      let users = t.users.get(period);
      if (users === undefined) t.users.set(period, (users = new Map()));
      users.set(speaker, (users.get(speaker) ?? 0) + 1);
    }
  }

  // ---- score ----
  const roomSize = new Set(Array.from(idx, (i) => corpus.speaker[i])).size;
  const minSpeakers = roomSize >= 8 ? 3 : 2;

  const found: BuzzWord[] = [];
  for (const [stem, t] of tallies) {
    if (t.total < MIN_COUNT) continue;
    const hit = scan(t.counts, periods.messages, MIN_RATIO);
    if (hit === null || hit.score < MIN_SCORE) continue;
    // The daily cap hides how much of it one person said, so ask the raw counts too.
    const uses = t.uses.reduce((a, b) => a + b, 0);
    if (Math.max(...[...t.people.values()].map((p) => p.count)) > uses * MAX_SHARE) continue;

    const users = new Map<number, number>();
    let days = 0;
    for (let p = hit.since; p <= hit.until; p++) {
      days += t.days[p];
      for (const [s, n] of t.users.get(p) ?? []) users.set(s, (users.get(s) ?? 0) + n);
    }
    if (days < MIN_DAYS || users.size < minSpeakers) continue;
    if (Math.max(...users.values()) > hit.count * MAX_SHARE) continue;

    const word = spelling(stem, t.forms);
    found.push({
      stem,
      word,
      total: uses,
      uses: t.uses,
      since: hit.since,
      until: hit.until,
      people: peopleOf(corpus, t.people, word),
      spellings: [...t.forms]
        .map(([text, count]) => ({ text, count }))
        .sort((a, b) => b.count - a.count || a.text.length - b.text.length),
      score: hit.score,
    });
  }

  // `중꺾마` and `중꺾마 진짜` are one craze. The longer form wins only when it is
  // how the word is usually said.
  const dropped = new Set<string>();
  for (const long of found) {
    for (const short of found) {
      if (long === short || long.stem.length <= short.stem.length) continue;
      if (!long.stem.includes(short.stem)) continue;
      if (long.since > short.until || short.since > long.until) continue;
      dropped.add(long.total >= short.total * 0.6 ? short.stem : long.stem);
    }
  }

  found.sort((a, b) => b.score - a.score);
  return { periods, words: found.filter((word) => !dropped.has(word.stem)) };
}

export function analyzeBuzz(view: View, tokenizer: Tokenizer | null): BuzzReport {
  const work = workOf(view);
  const { periods, words } = (work.crazes ??= findCrazes(view, work.words));
  const out: BuzzReport = { periods, current: [], past: [], topics: [] };
  if (periods === null) return out;

  const recent = periods.keys.length - (periods.unit === "week" ? 3 : 2);
  for (const word of words) {
    const kind = tokenizer?.lexicon(word.stem === word.word.replaceAll(" ", "") ? word.word : word.stem) ?? "new";
    if (kind === "ordinary") continue;
    const list = kind === "noun" ? out.topics : word.until >= recent ? out.current : out.past;
    if (list.length < LIST_N) list.push(word);
  }
  return out;
}

/** The plain stem when people do say it plain, else its commonest inflection. */
function spelling(stem: string, forms: Map<string, number>): string {
  const [top, n] = [...forms].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0];
  return (forms.get(stem) ?? 0) * 3 >= n ? stem : top;
}

/** 홍길동 is also called 길동, 길동이 and 길동아; none of those is a craze. */
export function nameKeys(speakers: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const name of speakers) {
    for (const part of name.toLowerCase().split(/\s+/)) {
      out.add(part);
      if (/^[가-힣]{3}$/.test(part)) {
        const given = part.slice(1);
        for (const form of [given, `${given}이`, `${given}아`, `${given}야`]) out.add(form);
      }
    }
  }
  return out;
}

/** Start of a period as epoch ms, for labels. */
export function periodStart(unit: PeriodUnit, key: number): Date {
  return unit === "month"
    ? new Date(Math.floor(key / 12), key % 12, 1)
    : new Date(new Date(key * DAY_MS).getUTCFullYear(), new Date(key * DAY_MS).getUTCMonth(), new Date(key * DAY_MS).getUTCDate());
}

export function formatPeriod(unit: PeriodUnit, key: number): string {
  const d = periodStart(unit, key);
  const yy = String(d.getFullYear()).slice(2);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return unit === "month" ? `${yy}.${mm}` : `${yy}.${mm}.${String(d.getDate()).padStart(2, "0")}`;
}
