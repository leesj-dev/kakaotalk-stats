import { dayIndex, monthIndex, weekdayOf } from "./dates";
import type { View } from "./view";
import { isOwnWords } from "./wordIndex";

export type PeriodUnit = "week" | "month";

export interface Periods {
  unit: PeriodUnit;
  /** `month`: months since year 0. `week`: day index of the Monday. Gaps included. */
  keys: number[];
  /** text messages in each period, the denominator for every rate */
  messages: Uint32Array;
}

/** Shorter than this there is no before and after to compare. */
const MIN_SPAN_DAYS = 42;
const MONTHLY_FROM_DAYS = 400;

function periodOf(unit: PeriodUnit, ts: number): number {
  if (unit === "month") return monthIndex(ts);
  const day = dayIndex(ts);
  return day - weekdayOf(day);
}

/** How far apart the keys of two periods in a row are. */
const stepOf = (unit: PeriodUnit) => (unit === "week" ? 7 : 1);

/** Offset into `keys` of the period a moment falls in. */
export function periodAt({ unit, keys }: Pick<Periods, "unit" | "keys">, ts: number): number {
  return (periodOf(unit, ts) - keys[0]) / stepOf(unit);
}

export function buildPeriods(view: View): Periods | null {
  const { idx, corpus } = view;
  if (idx.length === 0) return null;
  const from = corpus.ts[idx[0]];
  const to = corpus.ts[idx[idx.length - 1]];
  const span = dayIndex(to) - dayIndex(from) + 1;
  if (span < MIN_SPAN_DAYS) return null;

  const unit: PeriodUnit = span < MONTHLY_FROM_DAYS ? "week" : "month";
  const keys: number[] = [];
  for (let k = periodOf(unit, from); k <= periodOf(unit, to); k += stepOf(unit)) keys.push(k);

  const messages = new Uint32Array(keys.length);
  for (let k = 0; k < idx.length; k++) {
    if (!isOwnWords(corpus, idx[k])) continue;
    messages[periodAt({ unit, keys }, corpus.ts[idx[k]])]++;
  }
  return { unit, keys, messages };
}
