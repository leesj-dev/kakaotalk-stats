import { describe, expect, it } from "vitest";
import {
  buildReport,
  buildView,
  createRuleTokenizer,
  dayIndex,
  fullRange,
  monthTotals,
  runningTotal,
  slotOf,
  wordShifts,
  yearsOf,
  yearWindows,
} from "../src/analysis";
import { buildCorpus, type Corpus } from "../src/parser";

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const day = (y: number, m: number, d: number) => dayIndex(at(y, m, d));
const span = (r: { from: number; to: number }) => [dayIndex(r.from), dayIndex(r.to)];

function room(lines: Array<[number, string, string]>): Corpus {
  const messages = lines.map(([ts, speaker, text]) => ({ ts, speaker, text }));
  return buildCorpus([{ format: "android", roomName: "t", savedAt: null, messages, skippedLines: 0 }], { roomId: "t", roomName: "t" });
}

describe("year windows", () => {
  it("lists every calendar year touched", () => {
    expect(yearsOf({ from: at(2023, 12, 31), to: at(2025, 1, 1) })).toEqual([2023, 2024, 2025]);
  });

  it("stops last year on today's date", () => {
    const w = yearWindows({ from: at(2023, 5, 1), to: at(2025, 3, 10) }, 2024, 2025);
    expect(span(w.before)).toEqual([day(2024, 1, 1), day(2024, 3, 10)]);
    expect(span(w.after)).toEqual([day(2025, 1, 1), day(2025, 3, 10)]);
    expect(w).toMatchObject({ uneven: true, aligned: true });
    // The whole of the last shared day, whatever the hour the export was saved.
    expect(w.before.to).toBe(new Date(2024, 2, 11).getTime() - 1);
  });

  it("starts this year on the date the room was opened last year", () => {
    const w = yearWindows({ from: at(2024, 4, 5), to: at(2025, 9, 1) }, 2024, 2025);
    expect(span(w.before)).toEqual([day(2024, 4, 5), day(2024, 9, 1)]);
    expect(span(w.after)).toEqual([day(2025, 4, 5), day(2025, 9, 1)]);
  });

  it("keeps whole years when asked, or when they share no date", () => {
    const recorded = { from: at(2024, 10, 1), to: at(2025, 3, 10) };
    const apart = yearWindows(recorded, 2024, 2025);
    expect(apart.aligned).toBe(false);
    expect(span(apart.before)).toEqual([day(2024, 10, 1), day(2024, 12, 31)]);
    expect(span(apart.after)).toEqual([day(2025, 1, 1), day(2025, 3, 10)]);

    const whole = yearWindows({ from: at(2023, 5, 1), to: at(2025, 3, 10) }, 2024, 2025, true);
    expect(span(whole.before)).toEqual([day(2024, 1, 1), day(2024, 12, 31)]);
  });

  it("has nothing to even out between two complete years", () => {
    expect(yearWindows({ from: at(2022, 1, 1), to: at(2025, 3, 10) }, 2023, 2024).uneven).toBe(false);
  });

  it("does not run 29 February into March", () => {
    const w = yearWindows({ from: at(2022, 1, 1), to: at(2024, 2, 29) }, 2023, 2024);
    expect(span(w.before)).toEqual([day(2023, 1, 1), day(2023, 2, 28)]);
    expect(span(w.after)).toEqual([day(2024, 1, 1), day(2024, 2, 29)]);
  });
});

describe("year axes", () => {
  it("puts a date in the same place whether or not the year is a leap year", () => {
    expect(slotOf(day(2024, 3, 1))).toBe(60);
    expect(slotOf(day(2025, 3, 1))).toBe(60);
    expect(slotOf(day(2025, 12, 31))).toBe(365);
  });

  it("runs the total on through quiet days and stops at the window", () => {
    const corpus = room([[at(2025, 1, 2), "가", "하나"], [at(2025, 1, 2), "나", "둘"], [at(2025, 2, 1), "가", "셋"]]);
    const window = { from: at(2025, 1, 1, 0), to: at(2025, 2, 3) };
    const { time } = buildReport(corpus, { range: window });
    const total = runningTotal(time, window);
    expect([total[0], total[1], total[30], total[31], total[33]]).toEqual([0, 2, 2, 3, 3]);
    expect(total[34]).toBeNaN();
    const months = monthTotals(time, window, 2);
    expect(months.slice(0, 2)).toEqual([2, 1]);
    expect(months[2]).toBeNaN();
  });

  it("builds a report for a year nobody spoke in", () => {
    const corpus = room([[at(2023, 5, 2), "가", "하나"], [at(2025, 5, 2), "나", "둘"]]);
    const w = yearWindows(fullRange(corpus), 2024, 2025);
    expect(buildReport(corpus, { range: w.before }).overview.messages).toBe(0);
  });
});

describe("words between years", () => {
  const lines: Array<[number, string, string]> = [];
  for (let i = 0; i < 300; i++) {
    lines.push([at(2024, 5, 1) + i * 60_000, "가", `점심 ${i % 5 === 0 ? "학교" : "커피"}`]);
    // Twice the talk, so an unchanged word doubles in count without having grown.
    for (let j = 0; j < 2; j++) lines.push([at(2025, 5, 1) + (i * 2 + j) * 60_000, "가", `점심 ${i % 5 === 0 ? "회사" : "커피"}`]);
  }
  const corpus = room(lines);
  const w = yearWindows(fullRange(corpus), 2024, 2025);

  it("finds what was taken up and dropped, not what merely grew with the volume", () => {
    const { gained, lost } = wordShifts(buildView(corpus, w.before), buildView(corpus, w.after), createRuleTokenizer());
    expect(gained).toEqual([{ word: "회사", before: 0, after: 120 }]);
    expect(lost).toEqual([{ word: "학교", before: 60, after: 0 }]);
  });
});
