import { DayCursor, hourOf, monthIndex, weekdayOf } from "./dates";
import { sum } from "./stats";
import type { View } from "./view";

/** Consecutive days, by their first and last day index. */
interface Stretch {
  from: number;
  to: number;
  days: number;
}

/**
 * When the conversation happens.
 *
 * Weekday counts are normalised per weekday occurrence, because a range rarely
 * contains the same number of Mondays as Sundays and the raw bars lie about it.
 */
export interface TimeReport {
  /** contiguous day indices, first → last */
  days: number[];
  dailyTotal: Uint32Array;
  /** day × speaker, row-major. Lets short ranges skip the weekly roll-up. */
  dailyBySpeaker: Uint32Array;

  /** week-start day indices (Monday), contiguous, for the volume chart */
  weeks: number[];
  /** week × speaker, row-major */
  weeklyBySpeaker: Uint32Array;

  months: number[];
  /** month × speaker, row-major */
  monthlyBySpeaker: Uint32Array;

  byWeekday: Uint32Array;
  /** how many times each weekday occurs in the range */
  weekdayOccurrences: Uint32Array;
  /** weekday × speaker, row-major */

  byHour: Uint32Array;
  /** hour × speaker, row-major */
  byHourBySpeaker: Uint32Array;

  /** weekday × hour, row-major (7 × 24) */
  weekdayHour: Uint32Array;

  activeDays: number;
  spanDays: number;
  peakDay: { day: number; count: number } | null;
  /** longest run of consecutive days with at least one message */
  longestStreak: Stretch | null;
  /** longest run of consecutive days with none */
  longestSilence: Stretch | null;
  busiestHour: number;
  busiestWeekday: number;
}

/** Day, week or month → messages per speaker. */
type Rows = Map<number, Uint32Array>;

/** Every key from the first to the last, silent ones too, or the axis would close up over them. */
function contiguous(rows: Rows, step: number, speakerCount: number): { keys: number[]; table: Uint32Array } {
  const observed = [...rows.keys()].sort((a, b) => a - b);
  const keys: number[] = [];
  for (let key = observed[0]; key <= observed[observed.length - 1]; key += step) keys.push(key);
  const table = new Uint32Array(keys.length * speakerCount);
  keys.forEach((key, i) => {
    const row = rows.get(key);
    if (row !== undefined) table.set(row, i * speakerCount);
  });
  return { keys, table };
}

/** Of two as long as each other, the earlier one. */
const longer = (best: Stretch | null, next: Stretch) => (best === null || next.days > best.days ? next : best);

export function analyzeTime(view: View, speakerCount: number): TimeReport {
  const { idx, corpus } = view;
  const cursor = new DayCursor();

  const byWeekday = new Uint32Array(7);
  const byHour = new Uint32Array(24);
  const byHourBySpeaker = new Uint32Array(24 * speakerCount);
  const weekdayHour = new Uint32Array(7 * 24);

  const dayRows: Rows = new Map();
  const weekRows: Rows = new Map();
  const monthRows: Rows = new Map();
  const rowOf = (rows: Rows, key: number) => {
    let row = rows.get(key);
    if (row === undefined) rows.set(key, (row = new Uint32Array(speakerCount)));
    return row;
  };

  for (let k = 0; k < idx.length; k++) {
    const i = idx[k];
    const ts = corpus.ts[i];
    const s = corpus.speaker[i];
    const day = cursor.dayIndex(ts);
    const wd = weekdayOf(day);
    const hour = hourOf(ts);

    byWeekday[wd]++;
    byHour[hour]++;
    byHourBySpeaker[hour * speakerCount + s]++;
    weekdayHour[wd * 24 + hour]++;

    rowOf(dayRows, day)[s]++;
    rowOf(weekRows, day - wd)[s]++; // by the Monday of that week
    rowOf(monthRows, monthIndex(ts))[s]++;
  }

  const { keys: days, table: dailyBySpeaker } = contiguous(dayRows, 1, speakerCount);
  const { keys: weeks, table: weeklyBySpeaker } = contiguous(weekRows, 7, speakerCount);
  const { keys: months, table: monthlyBySpeaker } = contiguous(monthRows, 1, speakerCount);

  const spanDays = days.length;
  const dailyTotal = Uint32Array.from(days, (day) => sum(dayRows.get(day) ?? []));
  const weekdayOccurrences = new Uint32Array(7);
  for (const day of days) weekdayOccurrences[weekdayOf(day)]++;

  let peakDay: TimeReport["peakDay"] = null;
  let longestStreak: Stretch | null = null;
  let longestSilence: Stretch | null = null;
  for (let d = 0, from = 0; d < spanDays; d++) {
    if (peakDay === null || dailyTotal[d] > peakDay.count) peakDay = { day: days[d], count: dailyTotal[d] };

    // A stretch ends where talk gives way to silence or the other way round.
    const talked = dailyTotal[d] > 0;
    if (d + 1 < spanDays && dailyTotal[d + 1] > 0 === talked) continue;
    const stretch: Stretch = { from: days[from], to: days[d], days: d + 1 - from };
    if (talked) longestStreak = longer(longestStreak, stretch);
    else longestSilence = longer(longestSilence, stretch);
    from = d + 1;
  }

  let busiestHour = 0;
  for (let h = 1; h < 24; h++) if (byHour[h] > byHour[busiestHour]) busiestHour = h;

  // Compare weekday averages, not totals — otherwise the answer is just
  // "whichever weekday happened to occur most often in the range".
  let busiestWeekday = 0;
  let bestAvg = -1;
  for (let w = 0; w < 7; w++) {
    const avg = weekdayOccurrences[w] === 0 ? 0 : byWeekday[w] / weekdayOccurrences[w];
    if (avg > bestAvg) {
      bestAvg = avg;
      busiestWeekday = w;
    }
  }

  return {
    days,
    dailyTotal,
    dailyBySpeaker,
    weeks,
    weeklyBySpeaker,
    months,
    monthlyBySpeaker,
    byWeekday,
    weekdayOccurrences,
    byHour,
    byHourBySpeaker,
    weekdayHour,
    activeDays: dayRows.size,
    spanDays,
    peakDay,
    longestStreak,
    longestSilence,
    busiestHour,
    busiestWeekday,
  };
}
