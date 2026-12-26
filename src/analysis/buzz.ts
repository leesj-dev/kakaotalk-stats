import { dayIndex } from "./dates";
import { buildPeriods, periodAt, type Periods } from "./periods";
import { sum, tally } from "./stats";
import { buildStems, spelling } from "./stems";
import type { Tokenizer } from "./tokenize";
import { peopleOf, type WordUse } from "./usage";
import type { View } from "./view";
import { DAILY_CAP, nameKeys, standsAlone, wordIndexOf, type WordIndex } from "./wordIndex";

/**
 * Words the room caught, and words it dropped.
 *
 * The unit is the written form rather than the noun, since the analyser splits or
 * discards most new words (갓생 comes back as nothing at all). The test is a
 * temporal scan: is there one stretch of time where this word was used far more
 * than the message volume accounts for, by more than one person? Comparing one
 * half of the timeline with the other would miss a craze that dies midway.
 */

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

/** Everything the room took up, whether or not it is still in use. */
export const crazesOf = ({ current, past }: BuzzReport): BuzzWord[] => [...current, ...past];

const MIN_COUNT = 8;
const MIN_DAYS = 3;
const MIN_RATIO = 4;
/** Log-likelihood ratio a stretch has to clear; about e⁻¹² by chance per word. */
const MIN_SCORE = 12;
/** A word used through more of the range than this has no "outside" to compare with. */
const MAX_COVERAGE = 0.85;
/** Shown of each kind. */
const LIST_N = 12;
/** Past this one person's share, a word is their habit rather than a craze. */
const MAX_SHARE = 0.8;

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
    const period = periodAt(periods, ts);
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
      tally(t.forms, form);
      const person = t.people.get(speaker);
      if (person === undefined) t.people.set(speaker, { count: 1, at: i });
      else person.count++;

      if (tally(daily, `${speaker} ${stem}`) > DAILY_CAP) continue;
      t.counts[period]++;
      t.total++;
      if (t.lastDay !== day) {
        t.days[period]++;
        t.lastDay = day;
      }
      let users = t.users.get(period);
      if (users === undefined) t.users.set(period, (users = new Map()));
      tally(users, speaker);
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
    const uses = sum(t.uses);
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

const latest = new WeakMap<WordIndex, Crazes>();

/** Kept for as long as the index they were found in: a report asks before and after it teaches the analyser. */
function crazesIn(view: View): Crazes {
  const index = wordIndexOf(view);
  let crazes = latest.get(index);
  if (crazes === undefined) latest.set(index, (crazes = findCrazes(view, index)));
  return crazes;
}

export function analyzeBuzz(view: View, tokenizer: Tokenizer | null): BuzzReport {
  const { periods, words } = crazesIn(view);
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
