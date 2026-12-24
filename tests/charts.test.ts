import { describe, expect, it } from "vitest";
import { buildReport, createRuleTokenizer, monthIndex } from "../src/analysis";
import { buildCorpus } from "../src/parser";
import { monotonePath, niceTicks } from "../src/charts/scale";
import { monthTicks } from "../src/report/format";

describe("niceTicks", () => {
  it("steps by 1, 2 or 5 and always covers the peak", () => {
    expect(niceTicks(3870)).toEqual([0, 1000, 2000, 3000, 4000]);
    for (const max of [0.07, 1, 3, 9.9, 100, 101, 12345]) {
      const ticks = niceTicks(max);
      expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(max * 0.999);
      expect(ticks.length).toBeLessThanOrEqual(7);
    }
    expect(niceTicks(900)).toEqual([0, 200, 400, 600, 800, 1000]);
    expect(niceTicks(2, 4, 1)).toEqual([0, 1, 2]);
  });
});

describe("monotonePath", () => {
  it("never leaves the range of the two points it joins", () => {
    const points: Array<[number, number]> = [[0, 100], [10, 100], [20, 0], [30, 5], [40, 90]];
    const segments = monotonePath(points).split("C").slice(1);
    expect(segments).toHaveLength(4);
    segments.forEach((segment, i) => {
      const ys = segment.split(" ").map((pair) => Number(pair.split(",")[1]));
      const [lo, hi] = [points[i][1], points[i + 1][1]].sort((a, b) => a - b);
      for (const y of ys) {
        expect(y).toBeGreaterThanOrEqual(lo - 1e-6);
        expect(y).toBeLessThanOrEqual(hi + 1e-6);
      }
    });
  });
});

describe("monthTicks", () => {
  it("names the years once the span crosses one", () => {
    const from = 2022 * 12 + 7;
    const keys = Array.from({ length: 53 }, (_, i) => from + i);
    const labels = monthTicks({ unit: "month", keys }, 900).map((t) => t.label);
    expect(labels).toContain("2023년");
    expect(labels).toContain("2026년");
  });
});

describe("words taken up and dropped", () => {
  const say = (month: number, text: string, n: number) =>
    Array.from({ length: n }, (_, i) => ({
      ts: new Date(2025, month, 1 + (i % 28), 12, i % 60).getTime(),
      speaker: i % 2 === 0 ? "가온" : "나린",
      text,
    }));

  const months = Array.from({ length: 10 }, (_, m) => [
    ...say(m, "점심", 30),
    ...(m >= 6 ? say(m, "헬스장", 15) : []),
    ...(m < 4 ? say(m, "도서관", 15) : []),
    ...(m === 8 ? say(m, "이사", 40) : []),
  ]).flat();
  const messages = months.sort((a, b) => a.ts - b.ts);
  const report = () =>
    buildReport(buildCorpus([{ format: "android", roomName: "방", savedAt: null, messages, skippedLines: 0 }], { roomId: "r", roomName: "방" }), {
      tokenizer: createRuleTokenizer(),
    });

  it("lists each with the month it settled in or dropped out", () => {
    const words = report().words!;
    expect(words.rising.find((w) => w.word === "헬스장")?.month).toBe(monthIndex(new Date(2025, 6, 1).getTime()));
    expect(words.falling.find((w) => w.word === "도서관")?.month).toBe(monthIndex(new Date(2025, 3, 1).getTime()));
  });

  it("leaves out steady words and a one-month topic", () => {
    const words = report().words!;
    const listed = [...words.rising, ...words.falling].map((w) => w.word);
    expect(listed).not.toContain("점심");
    expect(listed).not.toContain("이사");
  });
});
