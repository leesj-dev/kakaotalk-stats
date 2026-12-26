import { sum } from "./stats";

export interface WordCount {
  word: string;
  count: number;
}

/** Prior strength for the log-odds ratio. Larger = more shrinkage. */
export const PRIOR = 500;

/** Latin words only — Korean has no case, so folding it would be a no-op anyway. */
const LATIN_WORD = /^[A-Za-z][A-Za-z0-9'’-]*$/;

function foldKey(word: string): string {
  return LATIN_WORD.test(word) ? word.toLowerCase() : word;
}

/**
 * Merge spellings that differ only in case, keeping the commonest one to show.
 *
 * Folding happens after counting rather than inside the tokenizer so the display
 * form survives: the key becomes `digitalt`, the label stays `digitalT`.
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

/** The `n` commonest, ties in dictionary order. */
export function topOf(counts: Map<string, number>, n: number): WordCount[] {
  // Comparing words is slow, so only those that can make the list are sorted.
  const least = counts.size <= n ? 0 : Float64Array.from(counts.values()).sort()[counts.size - n];
  return [...counts.entries()]
    .filter(([, count]) => count >= least)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([word, count]) => ({ word, count }));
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

/**
 * The words one part of the conversation leaned on, surest first: said at least
 * `min` times there, and well above their share of the whole. `overall` is
 * folded, `counts` is not.
 */
export function leaningWords(
  counts: Map<string, number>,
  overall: ReadonlyMap<string, number>,
  grandTotal: number,
  { min, limit }: { min: number; limit: number },
): WordCount[] {
  const folded = foldCounts(counts).counts;
  const said = sum(folded.values());
  return [...folded]
    .filter(([, n]) => n >= min)
    .map(([word, count]) => ({ word, count, z: logOdds(count, said, overall.get(word) ?? count, grandTotal) }))
    .filter((w) => w.z >= 2)
    .sort((a, b) => b.z - a.z)
    .slice(0, limit)
    .map(({ word, count }) => ({ word, count }));
}
