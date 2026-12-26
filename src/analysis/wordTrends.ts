import { sum } from "./stats";
import { foldCounts, leaningWords, type WordCount } from "./wordCounts";

/** A word whose place in the conversation grew or shrank over the whole span. */
export interface WordShift {
  word: string;
  total: number;
  /** when it settled in (rising) or dropped out (falling); null at the very edge */
  month: number | null;
}

/** What one month talked about that the others did not. */
export interface MonthWords {
  month: number;
  words: WordCount[];
}

const SHIFTS_SHOWN = 12;

/** The words each month leaned on. */
export function wordsOfMonths(
  byMonth: Map<number, Map<string, number>>,
  overall: ReadonlyMap<string, number>,
  grandTotal: number,
  label: (key: string) => string,
): MonthWords[] {
  if (byMonth.size < 2) return [];
  return [...byMonth]
    .sort((a, b) => a[0] - b[0])
    .map(([month, counts]) => ({
      month,
      words: leaningWords(counts, overall, grandTotal, { min: 5, limit: 4 }).map((w) => ({
        ...w,
        word: label(w.word),
      })),
    }))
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
export function findShifts(
  byMonth: Map<number, Map<string, number>>,
  candidates: WordCount[],
  label: (key: string) => string,
): { rising: WordShift[]; falling: WordShift[] } {
  const seen = [...byMonth.keys()].sort((a, b) => a - b);
  const first = seen[0];
  const span = seen.length === 0 ? 0 : seen[seen.length - 1] - first + 1;
  if (span < 4) return { rising: [], falling: [] };

  const counts = Array.from({ length: span }, (_, m) => foldCounts(byMonth.get(first + m) ?? new Map()).counts);
  const tokens = counts.map((c) => sum(c.values()));
  const typical = sum(tokens) / span;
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
