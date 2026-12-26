/**
 * Colour access for every chart.
 *
 * Charts never write a hex value. They ask for a slot (an identity) or a level
 * (a magnitude) and get a CSS variable back, so light/dark is one swap in
 * tokens.css and no chart can quietly invent a ninth hue.
 */

const SERIES_SLOTS = 8;

/** Identity colour. `slot` comes from the roster and never changes on filter. */
export function seriesColor(slot: number): string {
  return slot < 0 || slot >= SERIES_SLOTS ? "var(--c-s-other)" : `var(--c-s${slot + 1})`;
}

const SEQUENTIAL_STEPS = 8;

/** Magnitude colour: one hue, light → dark. `t` is 0–1. */
export function sequentialColor(t: number): string {
  if (!Number.isFinite(t)) return "var(--c-paper-deep)";
  const step = Math.max(0, Math.min(SEQUENTIAL_STEPS - 1, Math.round(t * (SEQUENTIAL_STEPS - 1))));
  return `var(--c-seq-${step})`;
}

/** Three times more or less than expected is the end of the scale. */
const DIVERGING_LIMIT = Math.log(3);

/**
 * Polarity colour for observed ÷ expected. 1.0 is "no relationship" and must
 * land on the neutral midpoint, so the scale is symmetric in log space.
 */
export function divergingColor(ratio: number): string {
  if (!Number.isFinite(ratio) || ratio <= 0) return "var(--c-paper-deep)";
  const t = Math.max(-1, Math.min(1, Math.log(ratio) / DIVERGING_LIMIT));
  if (t > 0.62) return "var(--c-div-pos-3)";
  if (t > 0.3) return "var(--c-div-pos-2)";
  if (t > 0.08) return "var(--c-div-pos-1)";
  if (t > -0.08) return "var(--c-div-mid)";
  if (t > -0.3) return "var(--c-div-neg-1)";
  if (t > -0.62) return "var(--c-div-neg-2)";
  return "var(--c-div-neg-3)";
}

export const DIVERGING_LEGEND: ReadonlyArray<{ color: string; label: string }> = [
  { color: "var(--c-div-neg-3)", label: "적게" },
  { color: "var(--c-div-neg-2)", label: "" },
  { color: "var(--c-div-neg-1)", label: "" },
  { color: "var(--c-div-mid)", label: "예상만큼" },
  { color: "var(--c-div-pos-1)", label: "" },
  { color: "var(--c-div-pos-2)", label: "" },
  { color: "var(--c-div-pos-3)", label: "자주" },
];
