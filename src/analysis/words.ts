import { extractDomains, isWritten, messageText } from "../parser";
import { monthIndex } from "./dates";
import { emojiIn } from "./emoji";
import { sum, tally } from "./stats";
import { laughterRuns, type NounReader, type Tokenizer } from "./tokenize";
import type { View } from "./view";
import { ALL_CLASSES, classOf, DEFAULT_CLASSES, NOUNS, plainWord, type WordClasses } from "./wordClass";
import { foldCounts, PRIOR, topOf, type WordCount } from "./wordCounts";
import { findShifts, wordsOfMonths, type MonthWords, type WordShift } from "./wordTrends";

export interface DistinctiveWord extends WordCount {
  /** z-score of the log-odds ratio; higher = more characteristic of this person */
  score: number;
  /** share of this speaker's tokens, for the tooltip */
  share: number;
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

/** The word lists a reader can narrow to some word classes. */
export interface WordRanking {
  top: WordCount[];
  topBySpeaker: WordCount[][];
  distinctive: DistinctiveWord[][];
}

/** `top`, `topBySpeaker` and `distinctive` are those of `DEFAULT_CLASSES`. */
export interface WordReport extends WordRanking {
  mode: Tokenizer["mode"];
  /** distinct nouns expected in a sample of `VOCABULARY_SAMPLE`; NaN below that */
  vocabulary: Float64Array;
  /** one for every choice of classes; `rankings[classes - 1]` */
  rankings: WordRanking[];
  rising: WordShift[];
  falling: WordShift[];
  /** months with something of their own to say, in order */
  monthly: MonthWords[];
  emojiTop: WordCount[];
  emojiBySpeaker: WordCount[][];
  laughter: LaughterProfile[];
  domains: WordCount[];
}

const TOP_N = 30;
const SHIFT_CANDIDATES = 400;

/**
 * Everyone's distinct-word count is measured on a sample of this many tokens.
 * Dividing distinct by total instead rewards silence: the ratio falls as anyone
 * talks more, so the quietest person always won.
 */
const VOCABULARY_SAMPLE = 500;

export function analyzeWords(
  view: View,
  tokenizer: NounReader,
  speakerCount: number,
  onProgress?: (done: number, total: number) => void,
): WordReport {
  const { idx, corpus } = view;

  const bySpeaker = Array.from({ length: speakerCount }, () => new Map<string, number>());
  const overall = new Map<string, number>();
  /** nouns only, for what is measured on them */
  const tokenTotals = new Uint32Array(speakerCount);

  const emojiPer = Array.from({ length: speakerCount }, () => new Map<string, number>());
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

    for (const d of extractDomains(text)) tally(domains, d);

    // Placeholders and file names carry no language: "사진" is no keyword, and
    // `파일: ㅋㅋ.jpg` is no laugh.
    if (!isWritten(corpus.kind[i])) continue;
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
      tally(emojiPer[s], emoji);
      tally(emojiAll, emoji);
    }

    const words = tokenizer.words(text, i);
    if (words.length === 0) continue;

    const mine = bySpeaker[s];
    const month = monthIndex(corpus.ts[i]);
    let ours = byMonth.get(month);
    if (ours === undefined) byMonth.set(month, (ours = new Map()));
    for (const word of words) {
      tally(mine, word);
      tally(overall, word);
      if (classOf(word) !== NOUNS) continue;
      tally(ours, word);
      tokenTotals[s]++;
    }
  }
  onProgress?.(idx.length, idx.length);

  const rankings: WordRanking[] = [];
  for (let classes = 1; classes <= ALL_CLASSES; classes++) {
    rankings.push(
      rank(
        ofClasses(overall, classes),
        bySpeaker.map((m) => ofClasses(m, classes)),
      ),
    );
  }

  // Trends, months and vocabulary are about what was talked of: nouns alone.
  const overallFolded = foldCounts(ofClasses(overall, NOUNS));
  const label = (key: string) => overallFolded.display.get(key) ?? key;
  const foldedBySpeaker = bySpeaker.map((m) => foldCounts(ofClasses(m, NOUNS)).counts);
  const grandTotal = sum(tokenTotals);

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
    for (const n of foldedBySpeaker[s].values()) vocabulary[s] += 1 - missed ** n;
  }

  return {
    mode: tokenizer.mode,
    vocabulary,
    ...rankings[DEFAULT_CLASSES - 1],
    rankings,
    rising,
    falling,
    monthly: wordsOfMonths(byMonth, overallFolded.counts, grandTotal, label),
    emojiTop: topOf(emojiAll, 16),
    emojiBySpeaker: emojiPer.map((m) => topOf(m, 8)),
    laughter,
    domains: topOf(domains, 12),
  };
}

/** The words of these classes, unmarked. A word read two ways is counted once. */
function ofClasses(counts: Map<string, number>, classes: WordClasses): Map<string, number> {
  const out = new Map<string, number>();
  for (const [word, n] of counts) {
    if ((classOf(word) & classes) === 0) continue;
    const plain = plainWord(word);
    out.set(plain, (out.get(plain) ?? 0) + n);
  }
  return out;
}

function rank(overall: Map<string, number>, bySpeaker: Array<Map<string, number>>): WordRanking {
  // Fold case-only variants before any ranking, so the same word cannot occupy
  // several slots. Everything downstream keys off the folded form.
  const overallFolded = foldCounts(overall);
  const label = (key: string) => overallFolded.display.get(key) ?? key;
  const foldedBySpeaker = bySpeaker.map((m) => foldCounts(m).counts);

  const totals = foldedBySpeaker.map((m) => sum(m.values()));
  const grandTotal = sum(totals);

  // ---- distinctive words: log-odds ratio with an informative Dirichlet prior ----
  // Raw frequency answers "what do we talk about"; this answers "what does THIS
  // person say that the others do not".
  const distinctive: DistinctiveWord[][] = [];
  for (let s = 0; s < bySpeaker.length; s++) {
    const mine = foldedBySpeaker[s];
    const n_i = totals[s];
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

  return {
    top: topOf(overallFolded.counts, TOP_N).map((w) => ({ ...w, word: label(w.word) })),
    topBySpeaker: foldedBySpeaker.map((m) => topOf(m, TOP_N).map((w) => ({ ...w, word: label(w.word) }))),
    distinctive,
  };
}
