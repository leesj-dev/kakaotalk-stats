import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildCorpus, parseWithFormat } from "../src/parser";
import { buildReport, createTokenizer } from "../src/analysis";

const GOLDEN = `${process.env.HOME}/Documents/Code/kakaotalk-stats/public/testChat.txt`;

/**
 * The whole pipeline on the largest real input available, with a wall-clock
 * budget. v1 did this synchronously on the main thread; the budget here is what
 * the worker has to stay inside for the progress bar to feel honest.
 */
describe.skipIf(!existsSync(GOLDEN))("end-to-end on 310k messages", () => {
  it("parses and analyses within budget", async () => {
    const text = readFileSync(GOLDEN, "utf8");

    const t0 = performance.now();
    const corpus = buildCorpus([parseWithFormat(text, "csv")], {
      roomId: "golden",
      roomName: "테스트",
    });
    const t1 = performance.now();

    const tokenizer = await createTokenizer({ properNouns: corpus.speakers });
    const t2 = performance.now();

    const report = buildReport(corpus, { tokenizer });
    const t3 = performance.now();

    // eslint-disable-next-line no-console
    console.log(
      [
        `  parse    ${(t1 - t0).toFixed(0)}ms  (${corpus.n.toLocaleString()} messages)`,
        `  tokenizer ${(t2 - t1).toFixed(0)}ms  (${tokenizer.mode})`,
        `  analyse  ${(t3 - t2).toFixed(0)}ms`,
        `  total    ${(t3 - t0).toFixed(0)}ms`,
        `  top words: ${report.words!.top.slice(0, 12).map((w) => w.word).join(", ")}`,
        `  distinctive[0]: ${report.words!.distinctive[0].slice(0, 6).map((w) => w.word).join(", ")}`,
        `  titles: ${report.titles.map((t) => `${t.label}=${report.speakers[t.speaker]}`).join(" ")}`,
        `  reply median: ${report.replies.overallMedian}ms over ${report.replies.events} events`,
      ].join("\n"),
    );

    expect(t3 - t0).toBeLessThan(40_000);
    expect(report.words!.top.length).toBeGreaterThan(10);
    // The tokenizer must not be emitting particles or bare jamo as words.
    for (const { word } of report.words!.top) {
      expect(word).not.toMatch(/^[ㄱ-ㆎ]+$/);
      expect(word.length).toBeGreaterThan(0);
    }
    tokenizer.release();
  }, 120_000);
});
