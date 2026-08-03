import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildCorpus,
  detectFormat,
  isSystem,
  Kind,
  messageText,
  NO_SPEAKER,
  parseWithFormat,
} from "../src/parser";

/**
 * A real (anonymised) 310k-line export, shipped with v1. Not vendored here —
 * the test skips when it is absent so CI stays green on a clean checkout.
 *
 * It is one ~10k-message export concatenated 31 times, which is why the invite
 * row and the CSV header both recur mid-file and the timeline is not monotonic.
 * That makes it a better stress case than a plain export, not a worse one.
 */
const GOLDEN = `${process.env.HOME}/Documents/Code/kakaotalk-stats/public/testChat.txt`;
const available = existsSync(GOLDEN);

describe.skipIf(!available)("golden: 310k-line macOS CSV export", () => {
  const text = readFileSync(GOLDEN, "utf8");

  it("detects the format without being told", () => {
    expect(detectFormat(text)?.format).toBe("csv");
  });

  const started = Date.now();
  const result = parseWithFormat(text, "csv");
  const corpus = buildCorpus([result], { roomId: "golden", roomName: "테스트" });
  const elapsed = Date.now() - started;

  it("parses every record", () => {
    expect(corpus.n).toBe(309938);
    expect(result.skippedLines).toBe(0);
  });

  it("finds exactly the four participants", () => {
    expect([...corpus.speakers].sort()).toEqual(["대화자1", "대화자2", "대화자3", "대화자4"]);
  });

  it("classifies all 31 invite rows as system, not speech", () => {
    let system = 0;
    for (let i = 0; i < corpus.n; i++) if (isSystem(corpus.kind[i])) system++;
    expect(system).toBe(31);
  });

  it("does not weld a repeated CSV header onto the message above it", () => {
    // This used to produce "…날라갈까?Date,User,Message" as one message body.
    // The 31 splice points in this particular file have no newline before the
    // header, so the header shares a physical line with the message above it and
    // no line-oriented parser can separate them — hence the "\n" in the needle.
    for (let i = 0; i < corpus.n; i++) {
      expect(messageText(corpus, i)).not.toContain("\nDate,User,Message");
    }
  });

  it("keeps commas inside messages", () => {
    // v1's `split(",", 3)` cut this row at its first comma.
    const first = messageText(corpus, 0);
    expect(first).toBe("대화자1님이 대화자3님, 대화자2님과 대화자4님을 초대했습니다.");
    expect(corpus.kind[0]).toBe(Kind.SystemMember);
  });

  it("attributes system rows to their acting user", () => {
    // The CSV export does name an author on invite rows, unlike the txt formats.
    expect(corpus.speaker[0]).not.toBe(NO_SPEAKER);
  });

  it("keeps the timeline sorted", () => {
    for (let i = 1; i < corpus.n; i++) {
      expect(corpus.ts[i]).toBeGreaterThanOrEqual(corpus.ts[i - 1]);
    }
  });

  it("parses in well under the budget", () => {
    // v1 froze the main thread for many seconds on this file.
    expect(elapsed).toBeLessThan(8000);
    // eslint-disable-next-line no-console
    console.log(`  golden parse: ${corpus.n} messages in ${elapsed}ms`);
  });
});
