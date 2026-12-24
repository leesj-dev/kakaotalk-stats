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

/** Space for a name beside the reply ring, and above and below it. */
export const RING_SIDE = 46;
export const RING_TOP = 26;

/** Shared by the ring and the matrix next to it, so the two are drawn the same size. */
export const ringDiameter = (width: number) => Math.max(240, Math.min(420, width)) - 2 * RING_SIDE;
