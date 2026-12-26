import { nameKeys, standsAlone, wordIndexOf } from "./buzz";
import { dayIndex, DAY_MS } from "./dates";
import type { Tokenizer } from "./tokenize";
import type { View } from "./view";

/**
 * Whose way of talking rubbed off on whom.
 *
 * A file can show the order and the amounts, never the cause: both may have got
 * a word from a video. So an adoption needs all of these, and the page says it
 * is an estimate.
 *
 * - the borrower wrote plenty without the word while the other already used it
 * - once they started, they kept at it
 * - in the month before, one person supplied most of the uses they saw
 */
export interface Adoption {
  word: string;
  from: number;
  to: number;
  /** when the borrower first used it */
  ts: number;
  /** the lender's uses before that */
  heard: number;
  /** the borrower's messages without it, since the lender's first */
  silent: number;
  /** the borrower's uses from then on */
  uses: number;
  score: number;
}

export interface InfluenceReport {
  /** surest first */
  adoptions: Adoption[];
}

const MIN_HEARD = 4;
const MIN_SILENT = 100;
const MIN_USES = 5;
const MIN_DAYS = 3;
const EXPOSURE_MS = 30 * DAY_MS;
/** One person's share of the recent uses by others. */
const MIN_SHARE = 0.6;
/** Expected uses in the silent stretch, had they always said it as often; about e⁻⁵ by chance. */
const MIN_EXPECTED = 5;
/** One person repeating a word all day counts this many times. */
const DAILY_CAP = 3;
const KEPT = 60;

export function analyzeInfluence(view: View, speakerCount: number, tokenizer: Tokenizer): InfluenceReport {
  const { corpus } = view;
  const S = speakerCount;

  // Messages are numbered per person, so "how much had they written by then"
  // is a subtraction.
  const written = new Uint32Array(S);
  const { own, start, words, vocabulary } = wordIndexOf(view);
  const days = Int32Array.from(own, (i) => dayIndex(corpus.ts[i]));
  /** by word, the messages it is in; a hole for one that does not stand alone */
  const usesOf = vocabulary.map((word): number[] | null => (standsAlone(word) ? [] : null));
  const rank: number[] = [];
  /** person → positions in `own` */
  const mine: number[][] = Array.from({ length: S }, () => []);
  for (let at = 0; at < own.length; at++) {
    const s = corpus.speaker[own[at]];
    rank.push(written[s]++);
    mine[s].push(at);
    for (let t = start[at]; t < start[at + 1]; t++) {
      const list = usesOf[words[t]];
      if (list !== null && list[list.length - 1] !== at) list.push(at);
    }
  }
  /** how many messages `s` had written before position `at` */
  const before = (s: number, at: number) => {
    let lo = 0;
    let hi = mine[s].length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (mine[s][mid] < at) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };

  const names = nameKeys(corpus.speakers);
  const found: Array<Adoption & { first: number }> = [];
  for (const [id, all] of usesOf.entries()) {
    const word = vocabulary[id];
    if (all === null || all.length < MIN_HEARD + MIN_USES || names.has(word)) continue;

    const bySpeaker = new Map<number, number[]>();
    let day = -1;
    const today = new Map<number, number>();
    for (const at of all) {
      const d = days[at];
      if (d !== day) {
        day = d;
        today.clear();
      }
      const s = corpus.speaker[own[at]];
      const n = (today.get(s) ?? 0) + 1;
      today.set(s, n);
      if (n > DAILY_CAP) continue;
      const list = bySpeaker.get(s);
      if (list === undefined) bySpeaker.set(s, [at]);
      else list.push(at);
    }
    if (bySpeaker.size < 2) continue;

    for (const [to, taken] of bySpeaker) {
      if (taken.length < MIN_USES) continue;
      if (new Set(taken.map((at) => days[at])).size < MIN_DAYS) continue;
      const first = taken[0];
      const ts = corpus.ts[own[first]];

      let from = -1;
      let most = 0;
      let seen = 0;
      for (const [s, list] of bySpeaker) {
        if (s === to) continue;
        const recent = list.filter((at) => at < first && corpus.ts[own[at]] >= ts - EXPOSURE_MS).length;
        seen += recent;
        if (recent > most) [from, most] = [s, recent];
      }
      if (from < 0 || most < seen * MIN_SHARE) continue;

      const lent = bySpeaker.get(from)!;
      const heard = lent.filter((at) => at < first).length;
      if (heard < MIN_HEARD) continue;
      const silent = rank[first] - before(to, lent[0]);
      if (silent < MIN_SILENT) continue;
      const expected = (taken.length / (written[to] - rank[first])) * silent;
      if (expected < MIN_EXPECTED) continue;

      // A trip or an exam is taken up by everybody too, and an everyday word is
      // nobody's to lend. What is left is slang, spellings and coinages.
      if (tokenizer.lexicon(word) !== "new") break;
      found.push({ word, from, to, ts, heard, silent, uses: taken.length, score: Math.log(expected) * Math.sqrt(taken.length), first });
    }
  }

  // `폼` and `폼미쳤다` begun in one message are one thing learnt.
  const best = new Map<string, (typeof found)[number]>();
  for (const a of found) {
    const key = `${a.to} ${a.first}`;
    const other = best.get(key);
    if (other === undefined || a.score > other.score) best.set(key, a);
  }

  const adoptions = [...best.values()].sort((a, b) => b.score - a.score);
  return { adoptions: adoptions.slice(0, KEPT).map(({ first: _, ...a }) => a) };
}
