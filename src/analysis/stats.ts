/** Small numeric helpers shared by the analysis passes. */

/** Linear-interpolated quantile of an ASCENDING array. */
export function quantileSorted(sorted: ArrayLike<number>, q: number): number {
  const n = sorted.length;
  if (n === 0) return Number.NaN;
  if (n === 1) return sorted[0];
  const pos = (n - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function medianSorted(sorted: ArrayLike<number>): number {
  return quantileSorted(sorted, 0.5);
}

export function median(values: Float64Array): number {
  if (values.length === 0) return Number.NaN;
  const copy = values.slice();
  copy.sort();
  return medianSorted(copy);
}

export function sum(values: ArrayLike<number>): number {
  let total = 0;
  for (let i = 0; i < values.length; i++) total += values[i];
  return total;
}

export function mean(values: ArrayLike<number>): number {
  return values.length === 0 ? Number.NaN : sum(values) / values.length;
}

/** Index of the largest value, or -1 for an empty input. */
export function argMax(values: ArrayLike<number>): number {
  let best = -1;
  let bestValue = -Infinity;
  for (let i = 0; i < values.length; i++) {
    if (values[i] > bestValue) {
      bestValue = values[i];
      best = i;
    }
  }
  return best;
}

/** Centred rolling median; `radius` neighbours on each side. */
export function rollingMedian(values: number[], radius: number): number[] {
  const out = new Array<number>(values.length);
  const window: number[] = [];
  for (let i = 0; i < values.length; i++) {
    window.length = 0;
    for (let j = Math.max(0, i - radius); j <= Math.min(values.length - 1, i + radius); j++) {
      if (Number.isFinite(values[j])) window.push(values[j]);
    }
    window.sort((a, b) => a - b);
    out[i] = window.length === 0 ? Number.NaN : medianSorted(window);
  }
  return out;
}
