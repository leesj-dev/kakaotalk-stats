import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildCorpus,
  classify,
  detectFormat,
  isSystem,
  Kind,
  messageText,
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
    expect(hello.speaker).toBe("안진형");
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
    expect(code.speaker).toBe("이승준");
  });

  it("skips nothing but the header", () => {
    expect(result.skippedLines).toBe(0);
  });
});

/**
 * The file the format was reverse-engineered from. Not vendored — the test
 * skips when it is absent.
 */
const REAL = `${process.env.HOME}/Downloads/Kakaotalk_Chat_Dev Team 3/Talk_2026.8.2 15:25-1.txt`;

describe.skipIf(!existsSync(REAL))("English iOS export: real file", () => {
  const text = readFileSync(REAL, "utf8");

  it("detects and parses the whole file", () => {
    expect(detectFormat(text)?.format).toBe("ios-en");

    const result = parseWithFormat(text, "ios-en");
    const corpus = buildCorpus([result], { roomId: "en", roomName: "Dev Team" });

    // 14 669 lines fold into 13 468 messages: the rest are continuation lines
    // of multi-line messages, day separators and blanks.
    expect(corpus.n).toBe(13_468);
    expect(result.skippedLines).toBe(0);
    expect([...corpus.speakers].sort()).toEqual(["안진형", "윤현승", "이승준"]);

    // 566 Photo, 48 Emoticons, 16 Video, 13 deleted — counted from the file.
    const tally = new Map<number, number>();
    for (let i = 0; i < corpus.n; i++) {
      tally.set(corpus.kind[i], (tally.get(corpus.kind[i]) ?? 0) + 1);
    }
    expect(tally.get(Kind.Photo)).toBe(566);
    expect(tally.get(Kind.Emoticon)).toBe(48);
    expect(tally.get(Kind.Video)).toBe(16);
    expect(tally.get(Kind.Deleted)).toBe(13);

    // The one invite line is the only member event, and it has no author.
    let system = 0;
    for (let i = 0; i < corpus.n; i++) if (isSystem(corpus.kind[i])) system++;
    expect(system).toBe(1);

    // Day separators must never end up inside a message body.
    for (let i = 0; i < corpus.n; i++) {
      expect(messageText(corpus, i)).not.toMatch(/^(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day,/);
    }
  });

  it("counts an English word once regardless of how it was capitalised", () => {
    const corpus = buildCorpus([parseWithFormat(text, "ios-en")], {
      roomId: "en",
      roomName: "Dev Team",
    });
    const report = buildReport(corpus, { tokenizer: createRuleTokenizer() });
    const top = report.words!.top;

    // `Oh`/`oh`/`OH` used to take three of the top twenty slots between them.
    const spellings = top.filter((w) => w.word.toLowerCase() === "wow");
    expect(spellings.length).toBeLessThanOrEqual(1);
    for (const word of top) {
      const same = top.filter((o) => o.word.toLowerCase() === word.word.toLowerCase());
      expect(same).toHaveLength(1);
    }
  });

  it("produces a full report", () => {
    const corpus = buildCorpus([parseWithFormat(text, "ios-en")], {
      roomId: "en",
      roomName: "Dev Team",
    });
    const report = buildReport(corpus, { tokenizer: createRuleTokenizer() });

    expect(report.overview.speakers).toBe(3);
    // 13 468 minus the one invite line and the 13 authorless deletions.
    expect(report.overview.messages).toBe(13_454);
    expect(report.replies.events).toBeGreaterThan(1_000);
    expect(report.replies.resolutionMs).toBe(60_000);
    expect(report.words!.top.length).toBeGreaterThan(10);
  });
});
