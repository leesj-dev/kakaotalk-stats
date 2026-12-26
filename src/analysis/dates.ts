/** Local-calendar helpers. Days are keyed by how many have passed since 1970-01-01. */

export const DAY_MS = 86_400_000;

/** Days since 1970-01-01 in the viewer's own calendar. */
export function dayIndex(ts: number): number {
  const d = new Date(ts);
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
}

export function dayIndexToParts(day: number): { year: number; month: number; date: number } {
  const d = new Date(day * DAY_MS);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, date: d.getUTCDate() };
}

/** Local midnight of a day index, as epoch ms. */
export function dayIndexToTs(day: number): number {
  const { year, month, date } = dayIndexToParts(day);
  return new Date(year, month - 1, date).getTime();
}

/** 0 = 월요일 … 6 = 일요일. */
export function weekdayOf(day: number): number {
  // 1970-01-01 was a Thursday (index 3 on a Monday-first week).
  return (((day + 3) % 7) + 7) % 7;
}

export const WEEKDAY_LABELS = ["월", "화", "수", "목", "금", "토", "일"] as const;

/** Months since year 0, so month arithmetic is plain integer arithmetic. */
export function monthIndex(ts: number): number {
  const d = new Date(ts);
  return d.getFullYear() * 12 + d.getMonth();
}

export function monthIndexToParts(m: number): { year: number; month: number } {
  return { year: Math.floor(m / 12), month: (m % 12) + 1 };
}

/** Hour of the local day, 0–23. */
export function hourOf(ts: number): number {
  return new Date(ts).getHours();
}

/**
 * Walking a sorted timeline, consecutive messages almost always share a day, so
 * this keeps the current day's bounds and only builds a Date when they are
 * crossed. Turns ~300k Date allocations into ~1 per calendar day.
 */
export class DayCursor {
  private start = Number.NaN;
  private end = Number.NaN;
  private index = 0;

  dayIndex(ts: number): number {
    if (!(ts >= this.start && ts < this.end)) {
      const d = new Date(ts);
      this.index = dayIndex(ts);
      this.start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      this.end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    }
    return this.index;
  }
}
