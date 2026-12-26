import { dayIndex, dayIndexToParts, hourOf, monthIndexToParts } from "./analysis/dates";
import type { Buckets } from "./charts/scale";

export const formatCount = (v: number) => v.toLocaleString("ko-KR");

export const formatPercent = (v: number, digits = 0) => (Number.isFinite(v) ? `${(v * 100).toFixed(digits)}%` : "—");

/** `2025.01.01` */
export function formatDay(day: number): string {
  const { year, month, date } = dayIndexToParts(day);
  return `${year}.${String(month).padStart(2, "0")}.${String(date).padStart(2, "0")}`;
}

/** `25.01` */
export function formatMonth(m: number): string {
  const { year, month } = monthIndexToParts(m);
  return `${String(year).slice(2)}.${String(month).padStart(2, "0")}`;
}

/** `1월 1일` */
export function formatMonthDay(day: number): string {
  const { month, date } = dayIndexToParts(day);
  return `${month}월 ${date}일`;
}

/** `2025년 1월 1일 ~ 12월 28일`; the year is not repeated within one year. */
export function formatSpan(from: number, to: number): string {
  const sameYear = dayIndexToParts(from).year === dayIndexToParts(to).year;
  return `${formatLongDay(from)} ~ ${sameYear ? formatMonthDay(to) : formatLongDay(to)}`;
}

export function formatLongDay(day: number): string {
  return `${dayIndexToParts(day).year}년 ${formatMonthDay(day)}`;
}

/** Leaves the year out when everything on screen happened in the same one. */
export function formatShortDay(ts: number, sameYear: boolean): string {
  const day = dayIndex(ts);
  return sameYear ? formatMonthDay(day) : formatLongDay(day);
}

export function formatPeriod(unit: Buckets["unit"], key: number): string {
  if (unit === "month") {
    const { year, month } = monthIndexToParts(key);
    return `${year}년 ${month}월`;
  }
  return `${formatLongDay(key)}${unit === "week" ? " 주" : ""}`;
}

/** To the minute, except where that would round a short one down to nothing. */
export const wholeMinutes = (ms: number) => (ms < 60_000 ? ms : Math.round(ms / 60_000) * 60_000);

/** `오후 8시 5분` */
export function formatClock(ts: number): string {
  const minutes = new Date(ts).getMinutes();
  return `${formatHour(hourOf(ts))}${minutes === 0 ? "" : ` ${minutes}분`}`;
}

/** `오전 0시`, `낮 12시`, `오후 8시` */
export function formatHour(hour: number): string {
  if (hour === 12) return "낮 12시";
  return hour < 12 ? `오전 ${hour}시` : `오후 ${hour - 12}시`;
}

/**
 * `45초`, `3분 20초`, `1시간 5분` — and `1분 미만` when the export's own
 * timestamp resolution cannot tell us any more than that.
 */
export function formatReplyTime(ms: number, resolutionMs: number): string {
  if (!Number.isFinite(ms)) return "—";
  if (ms < resolutionMs) return `${formatDuration(resolutionMs)} 미만`;
  return formatDuration(ms);
}

/** `45초`, `3분 20초`, `1시간 5분` — never a bare millisecond count. */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms)) return "—";
  const total = Math.round(ms / 1000);
  if (total < 60) return `${total}초`;
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (minutes < 60) return seconds === 0 ? `${minutes}분` : `${minutes}분 ${seconds}초`;
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  if (hours < 24) return rem === 0 ? `${hours}시간` : `${hours}시간 ${rem}분`;
  const days = Math.floor(hours / 24);
  return `${days}일 ${hours % 24}시간`;
}
