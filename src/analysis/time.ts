import { DayCursor, monthIndex, weekdayOf } from "./dates";
import type { View } from "./view";

/**
 * When the conversation happens.
 *
 * The 7×24 grid v1 shipped is kept only as a secondary view; the primary
 * readings are a weekday chart and an hour chart, split apart as requested.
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
  byWeekdayBySpeaker: Uint32Array;

  byHour: Uint32Array;
  /** hour × speaker, row-major */
  byHourBySpeaker: Uint32Array;

  /** weekday × hour, row-major (7 × 24) */
  weekdayHour: Uint32Array;

  activeDays: number;
  spanDays: number;
  peakDay: { day: number; count: number } | null;
  /** longest run of consecutive days with at least one message */
  longestStreak: { from: number; to: number; days: number } | null;
  /** longest run of consecutive days with none */
  longestSilence: { from: number; to: number; days: number } | null;
  busiestHour: number;
  busiestWeekday: number;
}

export function analyzeTime(view: View, speakerCount: number): TimeReport {
  const { idx, corpus } = view;
  const cursor = new DayCursor();

  const byWeekday = new Uint32Array(7);
  const byWeekdayBySpeaker = new Uint32Array(7 * speakerCount);
  const byHour = new Uint32Array(24);
  const byHourBySpeaker = new Uint32Array(24 * speakerCount);
  const weekdayHour = new Uint32Array(7 * 24);

  const dayCounts = new Map<number, number>();
  const dayRows = new Map<number, Uint32Array>();
  const monthCounts = new Map<number, Uint32Array>();
  const weekCounts = new Map<number, Uint32Array>();

  for (let k = 0; k < idx.length; k++) {
    const i = idx[k];
    const ts = corpus.ts[i];
    const s = corpus.speaker[i];
    const day = cursor.dayIndex(ts);
    const wd = weekdayOf(day);
    const hour = new Date(ts).getHours();

    byWeekday[wd]++;
    byWeekdayBySpeaker[wd * speakerCount + s]++;
    byHour[hour]++;
    byHourBySpeaker[hour * speakerCount + s]++;
    weekdayHour[wd * 24 + hour]++;

    dayCounts.set(day, (dayCounts.get(day) ?? 0) + 1);
    let drow = dayRows.get(day);
    if (drow === undefined) {
      drow = new Uint32Array(speakerCount);
      dayRows.set(day, drow);
    }
    drow[s]++;

    const week = day - wd; // Monday of that week
    let wrow = weekCounts.get(week);
    if (wrow === undefined) {
      wrow = new Uint32Array(speakerCount);
      weekCounts.set(week, wrow);
    }
    wrow[s]++;

    const m = monthIndex(ts);
    let mrow = monthCounts.get(m);
    if (mrow === undefined) {
      mrow = new Uint32Array(speakerCount);
      monthCounts.set(m, mrow);
    }
    mrow[s]++;
  }

  // ---- contiguous day axis (gaps included, so silence is visible) ----
  const observed = [...dayCounts.keys()].sort((a, b) => a - b);
  const firstDay = observed[0] ?? 0;
  const lastDay = observed[observed.length - 1] ?? 0;
  const spanDays = observed.length === 0 ? 0 : lastDay - firstDay + 1;

  const days: number[] = [];
  const dailyTotal = new Uint32Array(spanDays);
  const dailyBySpeaker = new Uint32Array(spanDays * speakerCount);
  const weekdayOccurrences = new Uint32Array(7);
  for (let d = 0; d < spanDays; d++) {
    const day = firstDay + d;
    days.push(day);
    dailyTotal[d] = dayCounts.get(day) ?? 0;
    const row = dayRows.get(day);
    if (row !== undefined) dailyBySpeaker.set(row, d * speakerCount);
    weekdayOccurrences[weekdayOf(day)]++;
  }

  // ---- streaks ----
  let peakDay: TimeReport["peakDay"] = null;
  let longestStreak: TimeReport["longestStreak"] = null;
  let longestSilence: TimeReport["longestSilence"] = null;
  let runStart = -1;
  let gapStart = -1;

  for (let d = 0; d < spanDays; d++) {
    const count = dailyTotal[d];
    if (peakDay === null || count > peakDay.count) peakDay = { day: firstDay + d, count };

    if (count > 0) {
      if (runStart < 0) runStart = d;
      if (gapStart >= 0) {
        const len = d - gapStart;
        if (longestSilence === null || len > longestSilence.days) {
          longestSilence = { from: firstDay + gapStart, to: firstDay + d - 1, days: len };
        }
        gapStart = -1;
      }
    } else {
      if (gapStart < 0) gapStart = d;
      if (runStart >= 0) {
        const len = d - runStart;
        if (longestStreak === null || len > longestStreak.days) {
          longestStreak = { from: firstDay + runStart, to: firstDay + d - 1, days: len };
        }
        runStart = -1;
      }
    }
  }
  if (runStart >= 0) {
    const len = spanDays - runStart;
    if (longestStreak === null || len > longestStreak.days) {
      longestStreak = { from: firstDay + runStart, to: lastDay, days: len };
    }
  }

  // ---- flatten the week/month maps ----
  // Silent weeks and months stay in, or the axis would close up over them.
  const weeksObserved = [...weekCounts.keys()].sort((a, b) => a - b);
  const weeks: number[] = [];
  if (weeksObserved.length > 0) {
    for (let w = weeksObserved[0]; w <= weeksObserved[weeksObserved.length - 1]; w += 7) weeks.push(w);
  }
  const weeklyBySpeaker = new Uint32Array(weeks.length * speakerCount);
  weeks.forEach((w, i) => {
    const row = weekCounts.get(w);
    if (row !== undefined) weeklyBySpeaker.set(row, i * speakerCount);
  });

  const monthsObserved = [...monthCounts.keys()].sort((a, b) => a - b);
  const months: number[] = [];
  if (monthsObserved.length > 0) {
    for (let m = monthsObserved[0]; m <= monthsObserved[monthsObserved.length - 1]; m++) {
      months.push(m);
    }
  }
  const monthlyBySpeaker = new Uint32Array(months.length * speakerCount);
  months.forEach((m, i) => {
    const row = monthCounts.get(m);
    if (row !== undefined) monthlyBySpeaker.set(row, i * speakerCount);
  });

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
    byWeekdayBySpeaker,
    byHour,
    byHourBySpeaker,
    weekdayHour,
    activeDays: observed.length,
    spanDays,
    peakDay,
    longestStreak,
    longestSilence,
    busiestHour,
    busiestWeekday,
  };
}
