import { extractDomains, isMedia, messageText } from "../parser";
import { monthIndex } from "./dates";
import { laughterRuns, type Tokenizer } from "./tokenize";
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

export interface WordTrend {
  word: string;
  total: number;
  /** parts-per-10 000 of that month's tokens, aligned with `months` */
  share: number[];
  /** month index where the word first sustained use */
  since: number;
  /** month index where the word was last in sustained use */
  until: number;
  /** how much later use exceeds earlier use, −1 … 1 */
  rise: number;
}

export interface LaughterProfile {
  /** share of this speaker's messages containing ㅋ/ㅎ/ㅠ/ㅜ */
  rate: number;
  /** mean run length, e.g. ㅋㅋㅋ → 3 */
  meanLength: number;
  /** run-length histogram, index 0 = length 1, capped at 10+ */
  histogram: Uint32Array;
}

export interface WordReport {
  mode: Tokenizer["mode"];
  months: number[];
  /** total noun tokens per speaker */
  tokenTotals: Uint32Array;
  /** distinct nouns per speaker */
  vocabulary: Uint32Array;
  top: WordCount[];
  topPerSpeaker: WordCount[][];
  distinctive: DistinctiveWord[][];
  trends: WordTrend[];
  emerging: WordTrend[];
  fading: WordTrend[];
  emojiTop: WordCount[];
  emojiPerSpeaker: WordCount[][];
  laughter: LaughterProfile[];
  domains: WordCount[];
}

const TOP_N = 30;
const TREND_WORDS = 200;
/** Prior strength for the log-odds ratio. Larger = more shrinkage. */
const PRIOR = 500;

const EMOJI = /\p{Extended_Pictographic}/u;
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

function countEmoji(text: string, into: Map<string, number>): number {
  if (!EMOJI.test(text)) return 0;
  let found = 0;
  // Segment by grapheme so a ZWJ sequence (👩‍👩‍👧) counts as one emoji.
  const segmenter = getSegmenter();
  if (segmenter !== null) {
    for (const { segment } of segmenter.segment(text)) {
      if (!EMOJI.test(segment)) continue;
      const key = emojiKey(segment);
      into.set(key, (into.get(key) ?? 0) + 1);
      found++;
    }
    return found;
  }
  for (const ch of text) {
    if (!EMOJI.test(ch)) continue;
    const key = emojiKey(ch);
    into.set(key, (into.get(key) ?? 0) + 1);
    found++;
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
function foldCounts(counts: Map<string, number>): {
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
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([word, count]) => ({ word, count }));
}

export function analyzeWords(
  view: View,
  tokenizer: Tokenizer,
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
  const laughRuns = new Uint32Array(speakerCount);
  const laughLengthTotal = new Uint32Array(speakerCount);
  const laughHistogram = Array.from({ length: speakerCount }, () => new Uint32Array(10));
  const speechMessages = new Uint32Array(speakerCount);

  const domains = new Map<string, number>();

  // Month-by-word counts, kept only for words that end up in the trend list.
  const monthSeen = new Set<number>();
  const monthWordCounts = new Map<number, Map<string, number>>();
  const monthTokenTotals = new Map<number, number>();

  const PROGRESS_EVERY = 20_000;

  for (let k = 0; k < idx.length; k++) {
    const i = idx[k];
    const s = corpus.speaker[i];
    speechMessages[s]++;

    const text = messageText(corpus, i);

    for (const d of extractDomains(text)) domains.set(d, (domains.get(d) ?? 0) + 1);

    const runs = laughterRuns(text);
    if (runs.length > 0) {
      laughMessages[s]++;
      for (const run of runs) {
        laughRuns[s]++;
        laughLengthTotal[s] += run.length;
        laughHistogram[s][Math.min(run.length, 10) - 1]++;
      }
    }

    countEmoji(text, emojiPer[s]);
    countEmoji(text, emojiAll);

    // Media placeholders carry no language; letting them through is how v1
    // ended up ranking "사진" as a top keyword.
    if (isMedia(corpus.kind[i])) continue;

    const nouns = tokenizer.nouns(text);
    if (nouns.length === 0) continue;

    const m = monthIndex(corpus.ts[i]);
    monthSeen.add(m);
    let mWords = monthWordCounts.get(m);
    if (mWords === undefined) {
      mWords = new Map<string, number>();
      monthWordCounts.set(m, mWords);
    }
    monthTokenTotals.set(m, (monthTokenTotals.get(m) ?? 0) + nouns.length);

    const mine = perSpeaker[s];
    for (const word of nouns) {
      mine.set(word, (mine.get(word) ?? 0) + 1);
      overall.set(word, (overall.get(word) ?? 0) + 1);
      mWords.set(word, (mWords.get(word) ?? 0) + 1);
    }
    tokenTotals[s] += nouns.length;

    if (k % PROGRESS_EVERY === 0) onProgress?.(k, idx.length);
  }
  onProgress?.(idx.length, idx.length);

  // Fold case-only variants before any ranking. Everything downstream — the
  // top list, the per-person log-odds, the monthly trends — keys off the folded
  // form so the same word cannot occupy several slots.
  const overallFolded = foldCounts(overall);
  const label = (key: string) => overallFolded.display.get(key) ?? key;
  const perSpeakerFolded = perSpeaker.map((m) => foldCounts(m).counts);
  const monthFolded = new Map<number, Map<string, number>>();
  for (const [m, words] of monthWordCounts) monthFolded.set(m, foldCounts(words).counts);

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
        if (z <= 0) continue;

        scored.push({ word: label(word), count: y_iw, score: z, share: y_iw / n_i });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    distinctive.push(scored.slice(0, TOP_N));
  }

  // ---- trends ----
  const months = [...monthSeen].sort((a, b) => a - b);
  const filledMonths: number[] = [];
  if (months.length > 0) {
    for (let m = months[0]; m <= months[months.length - 1]; m++) filledMonths.push(m);
  }

  const trendCandidates = topOf(overallFolded.counts, TREND_WORDS);
  const trends: WordTrend[] = trendCandidates.map(({ word: key, count }) => {
    const word = label(key);
    const share = filledMonths.map((m) => {
      const total = monthTokenTotals.get(m) ?? 0;
      if (total === 0) return 0;
      return ((monthFolded.get(m)?.get(key) ?? 0) / total) * 10_000;
    });

    const half = Math.floor(share.length / 2);
    const early = share.slice(0, half);
    const late = share.slice(half);
    const earlyMean = early.length === 0 ? 0 : early.reduce((a, b) => a + b, 0) / early.length;
    const lateMean = late.length === 0 ? 0 : late.reduce((a, b) => a + b, 0) / late.length;
    const rise =
      earlyMean + lateMean === 0 ? 0 : (lateMean - earlyMean) / (lateMean + earlyMean);

    // "Since"/"until" = the first and last month the word reached a fifth of
    // its peak use, which reads as the span it was actually in circulation.
    const peak = Math.max(...share, 0);
    let since = filledMonths[0] ?? 0;
    let until = filledMonths[filledMonths.length - 1] ?? 0;
    for (let i = 0; i < share.length; i++) {
      if (share[i] >= peak * 0.2 && share[i] > 0) {
        since = filledMonths[i];
        break;
      }
    }
    for (let i = share.length - 1; i >= 0; i--) {
      if (share[i] >= peak * 0.2 && share[i] > 0) {
        until = filledMonths[i];
        break;
      }
    }

    return { word, total: count, share, since, until, rise };
  });

  const enoughMonths = filledMonths.length >= 4;
  const emerging = trends
    .filter((t) => t.rise > 0.35 && t.total >= 25 && enoughMonths)
    .sort((a, b) => b.rise * Math.sqrt(b.total) - a.rise * Math.sqrt(a.total))
    .slice(0, 12);

  // The mirror image: words the group used to say and stopped saying.
  const fading = trends
    .filter((t) => t.rise < -0.35 && t.total >= 25 && enoughMonths)
    .sort((a, b) => a.rise * Math.sqrt(a.total) - b.rise * Math.sqrt(b.total))
    .slice(0, 12);

  // ---- laughter ----
  const laughter: LaughterProfile[] = [];
  for (let s = 0; s < speakerCount; s++) {
    laughter.push({
      rate: speechMessages[s] === 0 ? 0 : laughMessages[s] / speechMessages[s],
      meanLength: laughRuns[s] === 0 ? 0 : laughLengthTotal[s] / laughRuns[s],
      histogram: laughHistogram[s],
    });
  }

  const vocabulary = new Uint32Array(speakerCount);
  for (let s = 0; s < speakerCount; s++) vocabulary[s] = perSpeakerFolded[s].size;

  return {
    mode: tokenizer.mode,
    months: filledMonths,
    tokenTotals,
    vocabulary,
    top: topOf(overallFolded.counts, TOP_N).map((w) => ({ ...w, word: label(w.word) })),
    topPerSpeaker: perSpeakerFolded.map((m) =>
      topOf(m, TOP_N).map((w) => ({ ...w, word: label(w.word) })),
    ),
    distinctive,
    trends,
    emerging,
    fading,
    emojiTop: topOf(emojiAll, 16),
    emojiPerSpeaker: emojiPer.map((m) => topOf(m, 8)),
    laughter,
    domains: topOf(domains, 12),
  };
}
