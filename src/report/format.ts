import type { AxisTick } from "../charts/scale";
import { DAY_MS, dayIndex, dayIndexToParts } from "../analysis/dates";

/** `2025년 1월 1일 ~ 12월 28일`; the year is not repeated within one year. */
export function formatSpan(from: number, to: number): string {
  const a = dayIndexToParts(from);
  const b = dayIndexToParts(to);
  const end = a.year === b.year ? `${b.month}월 ${b.date}일` : longDay(to);
  return `${longDay(from)} ~ ${end}`;
}

export function longDay(day: number): string {
  const { year, month, date } = dayIndexToParts(day);
  return `${year}년 ${month}월 ${date}일`;
}

/** Leaves the year out when everything on screen happened in the same one. */
export function shortDay(ts: number, sameYear: boolean): string {
  const day = dayIndex(ts);
  const { month, date } = dayIndexToParts(day);
  return sameYear ? `${month}월 ${date}일` : longDay(day);
}

/** Keys count days, or months for a monthly bucket. */
export interface Buckets {
  unit: "day" | "week" | "month";
  keys: ArrayLike<number>;
}

export function periodLabel(periods: Buckets, i: number): string {
  const key = periods.keys[i];
  if (periods.unit === "month") return `${Math.floor(key / 12)}년 ${(key % 12) + 1}월`;
  const { year, month, date } = dayIndexToParts(key);
  return `${year}년 ${month}월 ${date}일${periods.unit === "week" ? " 주" : ""}`;
}

/** Where each month, or each few months, starts along the axis. */
export function monthTicks(periods: Buckets, room: number): AxisTick[] {
  const P = periods.keys.length;
  const parts = (key: number) =>
    periods.unit === "month" ? { year: Math.floor(key / 12), month: (key % 12) + 1 } : dayIndexToParts(key);
  const first = parts(periods.keys[0]);
  const last = parts(periods.keys[P - 1]);
  const from = first.year * 12 + first.month - 1;
  const to = last.year * 12 + last.month - 1;

  // Too short a stretch to be told by its months.
  if (periods.unit !== "month" && to - from < 2) {
    const every = Math.max(1, Math.ceil(P / Math.max(2, Math.floor(room / 76))));
    return Array.from({ length: Math.ceil(P / every) }, (_, i) => {
      const { month, date } = dayIndexToParts(periods.keys[i * every]);
      return { at: (i * every) / P, label: `${month}월 ${date}일` };
    });
  }

  const step = [1, 2, 3, 6, 12].find((s) => ((to - from + 1) / s) * 44 <= room) ?? 12;
  const out: AxisTick[] = [];
  for (let m = from; m <= to; m++) {
    if (m % step !== 0) continue;
    const at =
      periods.unit === "month"
        ? (m - periods.keys[0]) / P
        : (Date.UTC(Math.floor(m / 12), m % 12, 1) / DAY_MS - periods.keys[0]) / (P * (periods.unit === "week" ? 7 : 1));
    if (at < 0) continue;
    const year = m % 12 === 0 && first.year !== last.year;
    out.push({ at, label: year ? `${Math.floor(m / 12)}년` : `${(m % 12) + 1}월` });
  }
  return out;
}

/** To the minute, except where that would round a short one down to nothing. */
export const wholeMinutes = (ms: number) => (ms < 60_000 ? ms : Math.round(ms / 60_000) * 60_000);

/** `오후 8시 5분` */
export function clock(ts: number): string {
  const d = new Date(ts);
  const minutes = d.getMinutes();
  return `${hourName(d.getHours())}${minutes === 0 ? "" : ` ${minutes}분`}`;
}

/** `오전 0시`, `낮 12시`, `오후 8시` */
export function hourName(hour: number): string {
  if (hour === 12) return "낮 12시";
  return hour < 12 ? `오전 ${hour}시` : `오후 ${hour - 12}시`;
}
