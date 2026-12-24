import { describe, expect, it } from "vitest";
import { dayIndex, DIST_BINS, spread } from "../src/analysis";
import { coverMonths, coverYears } from "../src/report/cards/sheet";

const day = (y: number, m: number, d: number) => dayIndex(new Date(y, m - 1, d, 12).getTime());
const run = (from: number, to: number) => {
  const days = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return { days, dailyTotal: Uint32Array.from(days, (_, i) => i % 3) };
};

describe("cover calendar", () => {
  it("starts each month on its weekday and leaves unrecorded dates out", () => {
    const [nov, dec] = coverMonths(run(day(2024, 11, 29), day(2024, 12, 2)));
    expect([nov.month, nov.lead, nov.levels.length]).toEqual([11, 4, 30]); // a Friday
    expect(nov.levels[27]).toBeUndefined();
    expect(nov.levels[28]).toBe(0);
    expect(nov.levels[29]).toBeGreaterThan(0);
    expect([dec.month, dec.lead]).toEqual([12, 6]);
    expect(dec.levels[2]).toBeUndefined();
  });

  it("lays years out by month, by week only while they are few", () => {
    const two = coverYears(run(day(2024, 3, 1), day(2025, 2, 10)));
    expect(two.map((y) => y.year)).toEqual([2024, 2025]);
    expect(two[0].months.map((m) => m.length)).toEqual(new Array(12).fill(5));
    expect(two[0].months[1].every((v) => v === undefined)).toBe(true);
    expect(two[1].months[1].filter((v) => v !== undefined)).toHaveLength(2);
    const eight = coverYears(run(day(2018, 1, 1), day(2025, 1, 1)));
    expect(eight).toHaveLength(8);
    expect(eight[0].months[0]).toHaveLength(1);
  });
});

describe("reply distribution", () => {
  it("has no empty bins between whole seconds, and keeps its total", () => {
    const density = new Float64Array(DIST_BINS);
    for (let s = 0; s < 60; s++) spread(density, s * 1000, 1000, 1 / 60);
    const last = density.findLastIndex((v) => v > 0);
    expect([...density.slice(0, last)].every((v) => v > 0)).toBe(true);
    expect(density.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });
});
