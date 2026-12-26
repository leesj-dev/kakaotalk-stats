import { extractDomains, isMedia, Kind, messageText } from "../parser";
import { monthIndex } from "./dates";
import { laughterRuns, TEXT_EMOTICON, type Tokenizer } from "./tokenize";
import type { View } from "./view";

export interface WordCount {
  word: string;
  count: number;
}

export interface DistinctiveWord extends WordCount {
  /** z-score of the log-odds ratio; higher = more characteristic of this person */
  score: number;
  /** share of this speaker's tokens, for the tooltip */
  share: number;
}

/** A word whose place in the conversation grew or shrank over the whole span. */
export interface WordShift {
  word: string;
  total: number;
  /** when it settled in (rising) or dropped out (falling); null at the very edge */
  month: number | null;
}

export interface LaughterProfile {
  /** share of this speaker's text messages containing ㅋ or ㅎ */
  rate: number;
  /** share containing ㅠ or ㅜ */
  tearRate: number;
  /** mean run length of ㅋ/ㅎ, e.g. ㅋㅋㅋ → 3 */
  meanLength: number;
  /** run-length histogram, index 0 = length 1, capped at 10+ */
  histogram: Uint32Array;
  /** every ㅋ and ㅎ they typed */
  letters: number;
  /** their longest single run */
  longest: number;
}

/** What one month talked about that the others did not. */
export interface MonthWords {
  month: number;
  words: WordCount[];
}

export interface WordReport {
  mode: Tokenizer["mode"];
  /** total noun tokens per speaker */
  tokenTotals: Uint32Array;
  /** distinct nouns expected in a sample of `VOCABULARY_SAMPLE`; NaN below that */
  vocabulary: Float64Array;
  top: WordCount[];
  topPerSpeaker: WordCount[][];
  distinctive: DistinctiveWord[][];
  rising: WordShift[];
  falling: WordShift[];
  /** months with something of their own to say, in order */
  monthly: MonthWords[];
  emojiTop: WordCount[];
  emojiPerSpeaker: WordCount[][];
  laughter: LaughterProfile[];
  domains: WordCount[];
}

const TOP_N = 30;
const SHIFT_CANDIDATES = 400;
const SHIFTS_SHOWN = 12;
/** Prior strength for the log-odds ratio. Larger = more shrinkage. */
const PRIOR = 500;

/**
 * Everyone's distinct-word count is measured on a sample of this many tokens.
 * Dividing distinct by total instead rewards silence: the ratio falls as anyone
 * talks more, so the quietest person always won.
 */
export const VOCABULARY_SAMPLE = 500;

/** Flags are pairs of regional indicators, which are not pictographic. */
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
const NOT_EMOJI = /^[©®™]/;
/** Variation selectors 15/16 — the "text vs emoji presentation" markers. */
const VARIATION = /[︎️]/g;

/**
 * `✅` and `✅️` are the same emoji with and without the presentation
 * selector, and KakaoTalk emits both. Keying on the raw grapheme listed them
 * as two separate entries in the ranking.
 */
function emojiKey(segment: string): string {
  const stripped = segment.replace(VARIATION, "");
  return stripped === "" ? segment : stripped;
}

function emojiIn(text: string): string[] {
  const found = Array.from(text.matchAll(TEXT_EMOTICON), ([name]) => name);
  if (!EMOJI.test(text)) return found;
  // Segment by grapheme so a ZWJ sequence (👩‍👩‍👧) counts as one emoji.
  const segmenter = getSegmenter();
  if (segmenter !== null) {
    for (const { segment } of segmenter.segment(text)) {
      if (EMOJI.test(segment) && !NOT_EMOJI.test(segment)) found.push(emojiKey(segment));
    }
    return found;
  }
  for (const ch of text) {
    if (EMOJI.test(ch) && !NOT_EMOJI.test(ch)) found.push(emojiKey(ch));
  }
  return found;
}

let segmenterCache: Intl.Segmenter | null | undefined;
function getSegmenter(): Intl.Segmenter | null {
  if (segmenterCache === undefined) {
    segmenterCache =
      typeof Intl !== "undefined" && "Segmenter" in Intl
        ? new Intl.Segmenter("ko", { granularity: "grapheme" })
        : null;
  }
  return segmenterCache;
}

/** Latin words only — Korean has no case, so folding it would be a no-op anyway. */
const LATIN_WORD = /^[A-Za-z][A-Za-z0-9'’-]*$/;

function foldKey(word: string): string {
  return LATIN_WORD.test(word) ? word.toLowerCase() : word;
}

/**
 * Merge spellings that differ only in case, keeping the commonest one to show.
 *
 * In an English chat `Oh`, `oh` and `OH` are one word said 707 times, but they
 * were three separate rows taking three of the top twenty slots. Folding
 * happens after counting rather than inside the tokenizer so the display form
 * survives — the key becomes `digitalt`, the label stays `digitalT`.
 */
export function foldCounts(counts: Map<string, number>): {
  counts: Map<string, number>;
  display: Map<string, string>;
} {
  const folded = new Map<string, number>();
  const display = new Map<string, string>();
  const bestSurface = new Map<string, number>();

  for (const [surface, n] of counts) {
    const key = foldKey(surface);
    folded.set(key, (folded.get(key) ?? 0) + n);
    if (n > (bestSurface.get(key) ?? -1)) {
      bestSurface.set(key, n);
      display.set(key, surface);
    }
  }
  return { counts: folded, display };
}

function topOf(counts: Map<string, number>, n: number): WordCount[] {
  // Comparing words is slow, so only those that can make the list are sorted.
  const least = counts.size <= n ? 0 : Float64Array.from(counts.values()).sort()[counts.size - n];
  return [...counts.entries()]
    .filter(([, count]) => count >= least)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([word, count]) => ({ word, count }));
}

export function analyzeWords(
  view: View,
  tokenizer: { mode: Tokenizer["mode"]; nouns(text: string, i: number): readonly string[] },
  speakerCount: number,
  onProgress?: (done: number, total: number) => void,
): WordReport {
  const { idx, corpus } = view;

  const perSpeaker: Array<Map<string, number>> = Array.from(
    { length: speakerCount },
    () => new Map<string, number>(),
  );
  const overall = new Map<string, number>();
  const tokenTotals = new Uint32Array(speakerCount);

  const emojiPer: Array<Map<string, number>> = Array.from(
    { length: speakerCount },
    () => new Map<string, number>(),
  );
  const emojiAll = new Map<string, number>();

  const laughMessages = new Uint32Array(speakerCount);
  const tearMessages = new Uint32Array(speakerCount);
  const laughRuns = new Uint32Array(speakerCount);
  const laughLengthTotal = new Uint32Array(speakerCount);
  const laughLongest = new Uint32Array(speakerCount);
  const laughHistogram = Array.from({ length: speakerCount }, () => new Uint32Array(10));
  const speechMessages = new Uint32Array(speakerCount);

  const domains = new Map<string, number>();
  const byMonth = new Map<number, Map<string, number>>();

  const PROGRESS_EVERY = 20_000;

  for (let k = 0; k < idx.length; k++) {
    const i = idx[k];
    const s = corpus.speaker[i];
    if (k % PROGRESS_EVERY === 0) onProgress?.(k, idx.length);

    const text = messageText(corpus, i);

    for (const d of extractDomains(text)) domains.set(d, (domains.get(d) ?? 0) + 1);

    // Placeholders and file names carry no language; letting them through is how
    // v1 ended up ranking "사진" as a top keyword, and `파일: ㅋㅋ.jpg` as a laugh.
    if (isMedia(corpus.kind[i]) || corpus.kind[i] === Kind.Link) continue;
    speechMessages[s]++;

    if (/[ㅠㅜ]/.test(text)) tearMessages[s]++;
    const runs = laughterRuns(text);
    if (runs.length > 0) {
      laughMessages[s]++;
      for (const run of runs) {
        laughRuns[s]++;
        laughLengthTotal[s] += run.length;
        laughLongest[s] = Math.max(laughLongest[s], run.length);
        laughHistogram[s][Math.min(run.length, 10) - 1]++;
      }
    }

    for (const emoji of emojiIn(text)) {
      emojiPer[s].set(emoji, (emojiPer[s].get(emoji) ?? 0) + 1);
      emojiAll.set(emoji, (emojiAll.get(emoji) ?? 0) + 1);
    }

    const nouns = tokenizer.nouns(text, i);
    if (nouns.length === 0) continue;

    const mine = perSpeaker[s];
    const month = monthIndex(corpus.ts[i]);
    let ours = byMonth.get(month);
    if (ours === undefined) byMonth.set(month, (ours = new Map()));
    for (const word of nouns) {
      ours.set(word, (ours.get(word) ?? 0) + 1);
      mine.set(word, (mine.get(word) ?? 0) + 1);
      overall.set(word, (overall.get(word) ?? 0) + 1);
    }
    tokenTotals[s] += nouns.length;
  }
  onProgress?.(idx.length, idx.length);

  // Fold case-only variants before any ranking. Everything downstream — the
  // top list, the per-person log-odds — keys off the folded
  // form so the same word cannot occupy several slots.
  const overallFolded = foldCounts(overall);
  const label = (key: string) => overallFolded.display.get(key) ?? key;
  const perSpeakerFolded = perSpeaker.map((m) => foldCounts(m).counts);

  const grandTotal = tokenTotals.reduce((a, b) => a + b, 0);

  // ---- distinctive words: log-odds ratio with an informative Dirichlet prior ----
  // Raw frequency answers "what do we talk about"; this answers "what does THIS
  // person say that the others do not", which is the interesting question and
  // the one v1 never asked.
  const distinctive: DistinctiveWord[][] = [];
  for (let s = 0; s < speakerCount; s++) {
    const mine = perSpeakerFolded[s];
    const n_i = tokenTotals[s];
    const scored: DistinctiveWord[] = [];

    if (n_i > 0) {
      for (const [word, y_iw] of mine) {
        const y_w = overallFolded.counts.get(word) ?? 0;
        if (y_w < 5) continue; // too rare to say anything about anyone

        const alpha = PRIOR * (y_w / grandTotal);
        const otherCount = y_w - y_iw;
        const n_other = grandTotal - n_i;

        const mineOdds = (y_iw + alpha) / (n_i + PRIOR - y_iw - alpha);
        const theirOdds = (otherCount + alpha) / (n_other + PRIOR - otherCount - alpha);
        if (mineOdds <= 0 || theirOdds <= 0) continue;

        const delta = Math.log(mineOdds) - Math.log(theirOdds);
        const variance = 1 / (y_iw + alpha) + 1 / (otherCount + alpha);
        const z = delta / Math.sqrt(variance);
        // A room with a single word has nothing to set it against, and z is NaN.
        if (!(z > 0 && Number.isFinite(z))) continue;

        scored.push({ word: label(word), count: y_iw, score: z, share: y_iw / n_i });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    distinctive.push(scored.slice(0, TOP_N));
  }

  const { rising, falling } = findShifts(byMonth, topOf(overallFolded.counts, SHIFT_CANDIDATES), label);

  // ---- laughter ----
  const laughter: LaughterProfile[] = [];
  for (let s = 0; s < speakerCount; s++) {
    laughter.push({
      rate: speechMessages[s] === 0 ? 0 : laughMessages[s] / speechMessages[s],
      tearRate: speechMessages[s] === 0 ? 0 : tearMessages[s] / speechMessages[s],
      meanLength: laughRuns[s] === 0 ? 0 : laughLengthTotal[s] / laughRuns[s],
      histogram: laughHistogram[s],
      letters: laughLengthTotal[s],
      longest: laughLongest[s],
    });
  }

  const vocabulary = new Float64Array(speakerCount).fill(Number.NaN);
  for (let s = 0; s < speakerCount; s++) {
    if (tokenTotals[s] < VOCABULARY_SAMPLE) continue;
    const missed = 1 - VOCABULARY_SAMPLE / tokenTotals[s];
    vocabulary[s] = 0;
    for (const n of perSpeakerFolded[s].values()) vocabulary[s] += 1 - missed ** n;
  }

  return {
    mode: tokenizer.mode,
    tokenTotals,
    vocabulary,
    top: topOf(overallFolded.counts, TOP_N).map((w) => ({ ...w, word: label(w.word) })),
    topPerSpeaker: perSpeakerFolded.map((m) =>
      topOf(m, TOP_N).map((w) => ({ ...w, word: label(w.word) })),
    ),
    distinctive,
    rising,
    falling,
    monthly: wordsOfMonths(byMonth, overallFolded.counts, grandTotal, label),
    emojiTop: topOf(emojiAll, 16),
    emojiPerSpeaker: emojiPer.map((m) => topOf(m, 8)),
    laughter,
    domains: topOf(domains, 12),
  };
}

/**
 * z-score of the log-odds that a word belongs to one part of the conversation:
 * `n` of its `all` uses fell among the `said` words of that part.
 */
export function logOdds(n: number, said: number, all: number, grandTotal: number): number {
  const alpha = PRIOR * (all / grandTotal);
  const here = (n + alpha) / (said + PRIOR - n - alpha);
  const there = (all - n + alpha) / (grandTotal - said + PRIOR - (all - n) - alpha);
  return Math.log(here / there) / Math.sqrt(1 / (n + alpha) + 1 / (all - n + alpha));
}

/** The words each month leaned on, by the same log-odds as one person's words. */
function wordsOfMonths(
  byMonth: Map<number, Map<string, number>>,
  overall: Map<string, number>,
  grandTotal: number,
  label: (key: string) => string,
): MonthWords[] {
  if (byMonth.size < 2) return [];
  return [...byMonth]
    .sort((a, b) => a[0] - b[0])
    .map(([month, raw]) => {
      const counts = foldCounts(raw).counts;
      const said = [...counts.values()].reduce((a, b) => a + b, 0);
      const words = [...counts]
        .filter(([, n]) => n >= 5)
        .map(([key, n]) => {
          return { word: label(key), count: n, z: logOdds(n, said, overall.get(key) ?? n, grandTotal) };
        })
        .filter((w) => w.z >= 2)
        .sort((a, b) => b.z - a.z)
        .slice(0, 4)
        .map(({ word, count }) => ({ word, count }));
      return { month, words };
    })
    .filter((m) => m.words.length > 0);
}

/**
 * Words the group took up, and words it dropped.
 *
 * Compares how often a word came up in the first and the second half of the
 * span, per word said, so a busier half does not win by itself. The busiest
 * month of the half that leads is left out: a word that owes its lead to one
 * month is a craze or a topic, and `buzz.ts` already finds those. A half of two
 * months is too short to give one up.
 */
function findShifts(
  byMonth: Map<number, Map<string, number>>,
  candidates: WordCount[],
  label: (key: string) => string,
): { rising: WordShift[]; falling: WordShift[] } {
  const seen = [...byMonth.keys()].sort((a, b) => a - b);
  const first = seen[0];
  const span = seen.length === 0 ? 0 : seen[seen.length - 1] - first + 1;
  if (span < 4) return { rising: [], falling: [] };

  const counts = Array.from({ length: span }, (_, m) => foldCounts(byMonth.get(first + m) ?? new Map()).counts);
  const tokens = counts.map((c) => [...c.values()].reduce((a, b) => a + b, 0));
  const typical = tokens.reduce((a, b) => a + b, 0) / span;
  const half = Math.floor(span / 2);

  const rate = (uses: number[], from: number, to: number, skip: number) => {
    let used = 0;
    let said = 0;
    for (let m = from; m < to; m++) {
      if (m === skip) continue;
      used += uses[m];
      said += tokens[m];
    }
    return said === 0 ? 0 : used / said;
  };

  const rising: Array<WordShift & { score: number }> = [];
  const falling: Array<WordShift & { score: number }> = [];
  for (const { word: key, count: total } of candidates) {
    if (total < 25) continue;
    const uses = counts.map((c) => c.get(key) ?? 0);
    const grew = rate(uses, half, span, -1) > rate(uses, 0, half, -1);
    const [from, to] = grew ? [half, span] : [0, half];
    const busiest = uses.indexOf(Math.max(...uses.slice(from, to)), from);
    const lead = rate(uses, from, to, half >= 3 ? busiest : -1);
    const other = grew ? rate(uses, 0, half, -1) : rate(uses, half, span, -1);
    const change = lead + other === 0 ? 0 : (lead - other) / (lead + other);
    if (change <= 0.35) continue;

    // In use = at least a fifth of its peak. Months with hardly any talk are
    // left out of the peak, or two uses among ten words would set it.
    const shares = uses.map((n, m) => (tokens[m] < typical * 0.2 ? 0 : n / tokens[m]));
    const enough = Math.max(...shares) * 0.2;
    const since = shares.findIndex((v) => v > 0 && v >= enough);
    const until = shares.findLastIndex((v) => v > 0 && v >= enough);
    const at = grew ? since : until;
    const edge = grew ? 0 : span - 1;

    (grew ? rising : falling).push({
      word: label(key),
      total,
      month: at < 0 || at === edge ? null : first + at,
      score: change * Math.sqrt(total),
    });
  }

  const best = (list: Array<WordShift & { score: number }>) =>
    list
      .sort((a, b) => b.score - a.score)
      .slice(0, SHIFTS_SHOWN)
      .map(({ word, total, month }) => ({ word, total, month }));
  return { rising: best(rising), falling: best(falling) };
}
