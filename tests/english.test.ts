import { describe, expect, it } from "vitest";
import {
  buildCorpus,
  classify,
  detectFormat,
  Kind,
  parseWithFormat,
} from "../src/parser";
import { buildReport, createRuleTokenizer } from "../src/analysis";
import { IOS_EN } from "./fixtures";

describe("English iOS export", () => {
  const result = parseWithFormat(IOS_EN, "ios-en");

  it("is detected without being told", () => {
    expect(detectFormat(IOS_EN)?.format).toBe("ios-en");
  });

  it("reads a timestamp whose meridiem is preceded by U+202F", () => {
    // Apple writes a NARROW NO-BREAK SPACE there. An anchor with a plain space
    // matches nothing, which is what made the whole file unreadable.
    expect(IOS_EN).toContain(" ");
    const hello = result.messages.find((m) => m.text === "Hello")!;
    expect(hello.speaker).toBe("가온");
    expect(new Date(hello.ts).getFullYear()).toBe(2022);
    expect(new Date(hello.ts).getMonth()).toBe(7); // August
    expect(new Date(hello.ts).getHours()).toBe(22); // 10:49 PM
  });

  it("reads 12 AM as midnight and 12 PM as noon", () => {
    const midnight = result.messages.find((m) => m.text === "자정")!;
    const noon = result.messages.find((m) => m.text === "정오")!;
    expect(new Date(midnight.ts).getHours()).toBe(0);
    expect(new Date(noon.ts).getHours()).toBe(12);
  });

  it("treats a colon after the meridiem as an authorless system line", () => {
    const invite = result.messages.find((m) => m.text.includes("invited"))!;
    expect(invite.speaker).toBeNull();
    expect(classify(invite.text, invite.speaker)).toBe(Kind.SystemMember);
  });

  it("does not weld the day separator onto a message", () => {
    // "Wednesday, August 3, 2022" has no dashes and no timestamp.
    for (const m of result.messages) expect(m.text).not.toContain("Wednesday,");
  });

  it("recovers a deleted message that lost its whole header", () => {
    // The line arrives as a bare sentence with no timestamp and no author.
    const deleted = result.messages.filter((m) => m.text === "The message has been deleted.");
    expect(deleted).toHaveLength(1);
    expect(classify(deleted[0].text, deleted[0].speaker)).toBe(Kind.Deleted);
    // …and it is not glued to the message above it.
    expect(result.messages.some((m) => m.text === "Yes!")).toBe(true);
  });

  it("classifies the English placeholders", () => {
    expect(classify("Photo", "가온")).toBe(Kind.Photo);
    expect(classify("Video", "가온")).toBe(Kind.Video);
    expect(classify("Emoticons", "가온")).toBe(Kind.Emoticon);
    expect(classify("File: report.pdf", "가온")).toBe(Kind.File);
    // A sentence that merely starts with the word is still speech.
    expect(classify("Photo looks great", "가온")).toBe(Kind.Text);
  });

  it("keeps multi-line messages together", () => {
    const code = result.messages.find((m) => m.text.startsWith("try:"))!;
    expect(code.text).toContain("except:");
    expect(code.speaker).toBe("다솜");
  });

  it("skips nothing but the header", () => {
    expect(result.skippedLines).toBe(0);
  });
});

describe("English words", () => {
  it("are counted once regardless of how they were capitalised", () => {
    const lines = ["Oh wow", "oh nice", "OH pizza", "Pizza oh", "pizza wow"];
    const messages = Array.from({ length: 40 }, (_, k) => ({
      ts: new Date(2024, 2, 1 + Math.floor(k / 10), 9, k % 10).getTime(),
      speaker: k % 2 === 0 ? "가온" : "나린",
      text: lines[k % lines.length],
    }));
    const corpus = buildCorpus([{ format: "ios-en", roomName: null, savedAt: null, messages, skippedLines: 0 }], { roomId: "en", roomName: "en" });
    const { top } = buildReport(corpus, { tokenizer: createRuleTokenizer() }).words!;
    // `Oh`/`oh`/`OH` used to take three of the top twenty slots between them.
    const folded = top.map((w) => w.word.toLowerCase());
    expect(folded).toContain("pizza");
    expect(new Set(folded).size).toBe(folded.length);
  });
});
