import { DAY_MS, dayIndexToParts, monthIndexToParts } from "../analysis";
import { formatHour, formatMonthDay, formatPeriod } from "../format";

/** Round axis steps of 1, 2 or 5 × 10ⁿ from zero up to at least `max`. */
export function niceTicks(max: number, count = 4, minStep = 0): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = Math.max(minStep, max / count);
  const power = 10 ** Math.floor(Math.log10(raw));
  // Whichever of the round steps is nearest, never finer than asked for.
  const ratio = raw / power;
  const nearest = ratio >= 7 ? 10 : ratio >= 3 ? 5 : ratio >= 1.45 ? 2 : 1;
  const step = Math.max(minStep, nearest * power);
  const out: number[] = [];
  for (let i = 0; i <= Math.ceil(max / step - 1e-9); i++) out.push(i * step);
  return out;
}

/**
 * A smooth curve through every point that never overshoots them, so a rounded
 * line cannot invent a peak the data does not have (monotone cubic, as in
 * d3's curveMonotoneX).
 */
export function monotonePath(points: Array<[number, number]>): string {
  const n = points.length;
  if (n === 0) return "";
  if (n < 3) return `M${points.map((p) => p.join(",")).join("L")}`;

  const slope = (i: number) => (points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]);
  const tangent = new Array<number>(n);
  for (let i = 1; i < n - 1; i++) {
    const h0 = points[i][0] - points[i - 1][0];
    const h1 = points[i + 1][0] - points[i][0];
    const s0 = slope(i - 1);
    const s1 = slope(i);
    const p = (s0 * h1 + s1 * h0) / (h0 + h1);
    tangent[i] = (Math.sign(s0) + Math.sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p));
  }
  tangent[0] = (3 * slope(0) - tangent[1]) / 2;
  tangent[n - 1] = (3 * slope(n - 2) - tangent[n - 2]) / 2;

  let d = `M${points[0].join(",")}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    const dx = (x1 - x0) / 3;
    d += `C${x0 + dx},${y0 + dx * tangent[i]} ${x1 - dx},${y1 - dx * tangent[i + 1]} ${x1},${y1}`;
  }
  return d;
}

export interface AxisTick {
  /** Where along the periods it falls, 0 to 1. */
  at: number;
  label: string;
}

/** Keys count days, or months for a monthly bucket. */
export interface Buckets {
  unit: "day" | "week" | "month";
  keys: ArrayLike<number>;
}

/** One place on a time axis, with the name its tooltip and table row carry. */
export interface AxisPeriod {
  key: number;
  label: string;
}

export function axisPeriods({ unit, keys }: Buckets): AxisPeriod[] {
  return Array.from(keys, (key) => ({ key, label: formatPeriod(unit, key) }));
}

export const HOUR_PERIODS: AxisPeriod[] = Array.from({ length: 24 }, (_, h) => ({ key: h, label: formatHour(h) }));

/** Where each month, or each few months, starts along the axis. */
export function monthTicks(periods: Buckets, room: number): AxisTick[] {
  const P = periods.keys.length;
  const parts = (key: number) => (periods.unit === "month" ? monthIndexToParts(key) : dayIndexToParts(key));
  const first = parts(periods.keys[0]);
  const last = parts(periods.keys[P - 1]);
  const from = first.year * 12 + first.month - 1;
  const to = last.year * 12 + last.month - 1;

  // Too short a stretch to be told by its months.
  if (periods.unit !== "month" && to - from < 2) {
    const every = Math.max(1, Math.ceil(P / Math.max(2, Math.floor(room / 76))));
    return Array.from({ length: Math.ceil(P / every) }, (_, i) => ({
      at: (i * every) / P,
      label: formatMonthDay(periods.keys[i * every]),
    }));
  }

  const step = [1, 2, 3, 6, 12].find((s) => ((to - from + 1) / s) * 44 <= room) ?? 12;
  const out: AxisTick[] = [];
  for (let m = from; m <= to; m++) {
    if (m % step !== 0) continue;
    const at =
      periods.unit === "month"
        ? (m - periods.keys[0]) / P
        : (Date.UTC(Math.floor(m / 12), m % 12, 1) / DAY_MS - periods.keys[0]) /
          (P * (periods.unit === "week" ? 7 : 1));
    if (at < 0) continue;
    const year = m % 12 === 0 && first.year !== last.year;
    out.push({ at, label: year ? `${Math.floor(m / 12)}년` : `${(m % 12) + 1}월` });
  }
  return out;
}

/** Space for a name beside the reply ring, and above and below it. */
export const RING_SIDE = 46;
export const RING_TOP = 26;

/** Shared by the ring and the matrix next to it, so the two are drawn the same size. */
export const ringDiameter = (width: number) => Math.max(240, Math.min(420, width)) - 2 * RING_SIDE;

/** Reply gaps worth marking on an axis, as far as the export can tell them apart. */
export const gapTicks = (resolutionMs: number, capMs: number): number[] =>
  [10_000, 60_000, 600_000, 3_600_000].filter((ms) => ms >= resolutionMs && ms <= capMs);
