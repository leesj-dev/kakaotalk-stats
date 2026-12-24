import { isSystem, NO_SPEAKER, presentSpeakers, type Corpus } from "../parser";

export interface Range {
  /** epoch ms, inclusive */
  from: number;
  /** epoch ms, inclusive */
  to: number;
}

/**
 * A speaker's identity for the whole session: display order and colour slot are
 * decided ONCE from the unfiltered corpus and never move.
 *
 * The dataviz rule this enforces: colour follows the entity, not its current
 * rank. Filtering a person out must not repaint the survivors, so slots cannot
 * be handed out per render.
 */
export interface Roster {
  /** included speaker indices, most talkative first */
  order: number[];
  /** speaker index → 0–7, or -1 meaning "그 외" / excluded */
  slot: Int8Array;
  /** speaker index → total messages in the whole corpus, before exclusion */
  total: Uint32Array;
  names: string[];
  /** speakers the reader chose to leave out — bots, notice accounts */
  excluded: ReadonlySet<number>;
}

/** The palette has eight slots; a ninth series folds into "그 외" instead. */
export const MAX_SERIES = 8;

export function speakerTotals(corpus: Corpus): Uint32Array {
  const total = new Uint32Array(corpus.speakers.length);
  for (let i = 0; i < corpus.n; i++) {
    if (isSystem(corpus.kind[i])) continue;
    const s = corpus.speaker[i];
    if (s !== NO_SPEAKER) total[s]++;
  }
  return total;
}

export function buildRoster(corpus: Corpus, excluded: Iterable<number> = []): Roster {
  const total = speakerTotals(corpus);
  const skip = new Set(excluded);
  const present = presentSpeakers(corpus);

  const order = corpus.speakers
    .map((_, i) => i)
    .filter((i) => present.has(i) && !skip.has(i))
    .sort((a, b) => total[b] - total[a] || a - b);

  const slot = new Int8Array(corpus.speakers.length).fill(-1);
  for (let rank = 0; rank < order.length && rank < MAX_SERIES; rank++) {
    slot[order[rank]] = rank;
  }

  return { order, slot, total, names: corpus.speakers, excluded: skip };
}

/**
 * The set of messages an analysis pass runs over: inside the date range,
 * authored by a person, and by a person the reader kept.
 *
 * System lines are excluded here and counted separately — v1's CSV path let
 * them through as real speech.
 */
export interface View {
  corpus: Corpus;
  range: Range;
  /** message indices, ascending */
  idx: Uint32Array;
  /** system messages inside the range */
  systemCount: number;
  /** messages dropped because their author was excluded */
  excludedCount: number;
}

export function fullRange(corpus: Corpus): Range {
  if (corpus.n === 0) return { from: 0, to: 0 };
  return { from: corpus.ts[0], to: corpus.ts[corpus.n - 1] };
}

/** Index of the first message at or after `ts`. */
export function lowerBound(ts: Float64Array, n: number, value: number): number {
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (ts[mid] < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function buildView(
  corpus: Corpus,
  range: Range,
  excluded: ReadonlySet<number> = new Set(),
): View {
  const start = lowerBound(corpus.ts, corpus.n, range.from);
  const end = lowerBound(corpus.ts, corpus.n, range.to + 1);

  const idx = new Uint32Array(end - start);
  let k = 0;
  let systemCount = 0;
  let excludedCount = 0;
  for (let i = start; i < end; i++) {
    const s = corpus.speaker[i];
    if (isSystem(corpus.kind[i]) || s === NO_SPEAKER) {
      systemCount++;
      continue;
    }
    if (excluded.has(s)) {
      excludedCount++;
      continue;
    }
    idx[k++] = i;
  }

  return { corpus, range, idx: idx.subarray(0, k), systemCount, excludedCount };
}
