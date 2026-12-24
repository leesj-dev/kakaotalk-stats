import { describe, expect, it } from "vitest";
import { buildReport } from "../src/analysis";
import { buildCorpus, parseWithFormat } from "../src/parser";
import { MEASURES } from "../src/report/measures";
import { ANDROID } from "./fixtures";

describe("time of day measures", () => {
  it("cover the whole day between them", () => {
    const report = buildReport(buildCorpus([parseWithFormat(ANDROID, "android")], { roomId: "r", roomName: "방" }));
    const parts = MEASURES.filter((m) => /^\d+~\d+시$/.test(m.label));
    expect(parts.map((m) => m.label)).toEqual(["0~6시", "6~12시", "12~18시", "18~24시"]);
    const spoke = report.traits.filter((t) => t.messages > 0);
    expect(spoke.length).toBeGreaterThan(0);
    for (const t of spoke) expect(parts.reduce((sum, m) => sum + m.get(report, t), 0)).toBeCloseTo(1);
  });
});
