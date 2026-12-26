/** `12% 증가`; from nothing there is no percentage to give. */
export function changeOf(before: number, after: number): string {
  if (!Number.isFinite(before) || !Number.isFinite(after)) return "";
  if (before === after) return "변화 없음";
  if (before === 0) return "새로 생김";
  if (after === 0) return "없어짐";
  const change = after / before - 1;
  if (change >= 1) return `${(after / before).toFixed(1)}배`;
  const points = Math.round(Math.abs(change) * 100);
  return points === 0 ? "변화 없음" : `${points}% ${change > 0 ? "증가" : "감소"}`;
}

/** Rates are compared by the points between them: 2% to 4% is not "twice as rude". */
export function pointsOf(before: number, after: number): string {
  if (!Number.isFinite(before) || !Number.isFinite(after)) return "";
  const points = (after - before) * 100;
  return Math.abs(points) < 0.05 ? "변화 없음" : `${points > 0 ? "+" : "−"}${Math.abs(points).toFixed(1)}%p`;
}
