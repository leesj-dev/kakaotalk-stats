import type { ReplyEvents } from "./replies";
import { medianSorted, tally } from "./stats";

export interface PairChemistry {
  a: number;
  b: number;
  /** replies exchanged in both directions */
  mutual: number;
  /** observed ÷ expected; 1.0 means "exactly as often as chance" */
  ratio: number;
  /** median of both directions combined, ms */
  medianMs: number;
  /** 0–1: how evenly the replying is split between them */
  reciprocity: number;
}

export interface NetworkReport {
  speakerCount: number;
  /**
   * `from * speakerCount + to` → times `to` answered `from`, for the pairs that
   * did. An open chat has thousands of people, and hardly any two of them meet.
   */
  answers: Map<number, number>;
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
 * read as observed ÷ expected. The messages of `from` are shared out among
 * everybody else by how much each of them replies overall; leaving `from` in
 * would expect answers to oneself and push every real pair above 1.
 *
 * 1.0 is "no relationship", 2.0 is "these two answer each other twice as often
 * as their volumes alone would predict".
 */
export function analyzeNetwork(events: ReplyEvents, speakerCount: number): NetworkReport {
  const S = speakerCount;
  const answers = new Map<number, number>();
  const sent = new Uint32Array(S);
  const received = new Uint32Array(S);
  /** `lower index * S + higher index` → every gap between the two, either way */
  const gaps = new Map<number, number[]>();

  for (let i = 0; i < events.n; i++) {
    const from = events.target[i];
    const to = events.responder[i];
    const key = from * S + to;
    tally(answers, key);
    received[from]++;
    sent[to]++;
    const pair = Math.min(from, to) * S + Math.max(from, to);
    const list = gaps.get(pair);
    if (list === undefined) gaps.set(pair, [events.gapMs[i]]);
    else list.push(events.gapMs[i]);
  }

  const network: NetworkReport = { speakerCount: S, answers, sent, received, pairs: [], total: events.n };
  for (const pair of [...gaps.keys()].sort((x, y) => x - y)) {
    const a = Math.floor(pair / S);
    const b = pair % S;
    if (a === b) continue;
    const ab = answersOf(network, a, b);
    const ba = answersOf(network, b, a);
    const chance = expectedOf(network, a, b) + expectedOf(network, b, a);
    network.pairs.push({
      a,
      b,
      mutual: ab + ba,
      ratio: chance === 0 ? Number.NaN : (ab + ba) / chance,
      medianMs: medianSorted(gaps.get(pair)!.sort((x, y) => x - y)),
      reciprocity: Math.min(ab, ba) / Math.max(ab, ba),
    });
  }
  network.pairs.sort((x, y) => (y.ratio || 0) - (x.ratio || 0));
  return network;
}

/** Times `to` answered `from`. */
export function answersOf(network: NetworkReport, from: number, to: number): number {
  return network.answers.get(from * network.speakerCount + to) ?? 0;
}

/**
 * How often `to` would answer `from` by chance. Not fitted to both margins at
 * once: with an empty diagonal, three people's margins fix every pair, and each
 * would come out at exactly 1.
 */
function expectedOf({ sent, received, total }: NetworkReport, from: number, to: number): number {
  const others = total - sent[from];
  return others === 0 ? 0 : (received[from] * sent[to]) / others;
}

/** Observed ÷ expected for `to` answering `from`; NaN where there is nothing to expect. */
export function ratioOf(network: NetworkReport, from: number, to: number): number {
  const chance = from === to ? 0 : expectedOf(network, from, to);
  return chance === 0 ? Number.NaN : answersOf(network, from, to) / chance;
}

/** A pair that met three times can score anything; fewer replies than this and it is not ranked. */
export function pairFloor(network: NetworkReport): number {
  return Math.max(10, network.total * 0.01);
}
