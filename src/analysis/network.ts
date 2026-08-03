import type { ReplyEvents } from "./reply";
import { medianSorted } from "./stats";

export interface PairChemistry {
  a: number;
  b: number;
  /** replies exchanged in both directions */
  mutual: number;
  /** observed ÷ expected; 1.0 means "exactly as often as chance" */
  oe: number;
  /** median of both directions combined, ms */
  medianMs: number;
  /** 0–1: how evenly the replying is split between them */
  reciprocity: number;
}

export interface NetworkReport {
  speakerCount: number;
  /** row-major S×S: matrix[from * S + to] = times `to` answered `from` */
  matrix: Uint32Array;
  /** row-major S×S observed ÷ expected */
  oe: Float64Array;
  /** speaker → replies they sent */
  sent: Uint32Array;
  /** speaker → replies they received */
  received: Uint32Array;
  pairs: PairChemistry[];
  total: number;
}

/**
 * Who talks to whom.
 *
 * Raw reply counts are useless in a group chat: the loudest person tops every
 * row and every column simply because they are in more adjacent pairs. What
 * carries information is how the count compares to chance, so the matrix is
 * reported as observed ÷ expected, with expected = rowTotal × colTotal ÷ grand
 * total. 1.0 is "no relationship", 2.0 is "these two answer each other twice as
 * often as their volumes alone would predict".
 */
export function analyzeNetwork(events: ReplyEvents, speakerCount: number): NetworkReport {
  const S = speakerCount;
  const matrix = new Uint32Array(S * S);
  const gaps: number[][] = Array.from({ length: S * S }, () => []);

  for (let i = 0; i < events.n; i++) {
    const from = events.target[i];
    const to = events.responder[i];
    matrix[from * S + to]++;
    gaps[from * S + to].push(events.gapMs[i]);
  }

  const rowSum = new Uint32Array(S);
  const colSum = new Uint32Array(S);
  let total = 0;
  for (let a = 0; a < S; a++) {
    for (let b = 0; b < S; b++) {
      const v = matrix[a * S + b];
      rowSum[a] += v;
      colSum[b] += v;
      total += v;
    }
  }

  const oe = new Float64Array(S * S).fill(Number.NaN);
  for (let a = 0; a < S; a++) {
    for (let b = 0; b < S; b++) {
      if (a === b || total === 0) continue;
      const expected = (rowSum[a] * colSum[b]) / total;
      oe[a * S + b] = expected === 0 ? Number.NaN : matrix[a * S + b] / expected;
    }
  }

  const pairs: PairChemistry[] = [];
  for (let a = 0; a < S; a++) {
    for (let b = a + 1; b < S; b++) {
      const ab = matrix[a * S + b];
      const ba = matrix[b * S + a];
      const mutual = ab + ba;
      if (mutual === 0) continue;

      const expected =
        total === 0 ? 0 : (rowSum[a] * colSum[b] + rowSum[b] * colSum[a]) / total;
      const both = gaps[a * S + b].concat(gaps[b * S + a]).sort((x, y) => x - y);

      pairs.push({
        a,
        b,
        mutual,
        oe: expected === 0 ? Number.NaN : mutual / expected,
        medianMs: both.length === 0 ? Number.NaN : medianSorted(both),
        reciprocity: Math.min(ab, ba) / Math.max(ab, ba),
      });
    }
  }
  pairs.sort((x, y) => (y.oe || 0) - (x.oe || 0));

  return { speakerCount: S, matrix, oe, sent: colSum, received: rowSum, pairs, total };
}
