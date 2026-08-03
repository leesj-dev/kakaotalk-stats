import { describe, expect, it } from "vitest";
import { ANDROID, CSV, IOS, PC_TXT } from "./fixtures";
import {
  buildCorpus,
  classify,
  detectFormat,
  extractDomains,
  Kind,
  messageText,
  NO_SPEAKER,
  parseWithFormat,
  roomNameFromFilename,
  type SourceFormat,
} from "../src/parser";

const CASES: Array<[SourceFormat, string]> = [
  ["android", ANDROID],
  ["ios", IOS],
  ["pc-txt", PC_TXT],
  ["csv", CSV],
];

describe("format detection", () => {
  for (const [format, text] of CASES) {
    it(`detects ${format}`, () => {
      expect(detectFormat(text)?.format).toBe(format);
    });
  }

  it("returns null for something that is not a chat export", () => {
    expect(detectFormat("hello\nworld\nnothing to see here")).toBeNull();
  });

  it("is not fooled by a CSV that happens to contain Korean", () => {
    expect(detectFormat("이름,나이\n가온,20\n나린,21")).toBeNull();
  });
});

describe.each(CASES)("%s parsing", (format, text) => {
  const result = parseWithFormat(text, format);
  const bySpeaker = (name: string) => result.messages.filter((m) => m.speaker === name);

  it("keeps a message containing ', ' intact", () => {
    // v1: `line.split(", ", 2)` dropped everything after the second ", ".
    expect(result.messages.some((m) => m.text === "안녕, 오늘 뭐해?")).toBe(true);
  });

  it("keeps a message containing ' : ' intact", () => {
    // v1: `content.split(" : ")` dropped everything after the second " : ".
    const m = result.messages.find((x) => x.speaker === "나린" && x.text.startsWith("시간"));
    expect(m?.text).toBe("시간 : 세시쯤 어때");
  });

  it("welds continuation lines onto their message", () => {
    const m = result.messages.find((x) => x.text.startsWith("좋아"));
    expect(m?.text).toContain("두 번째 줄이야");
    expect(m?.speaker).toBe("가온");
  });

  it("does not throw on a member-event line and does not count it as speech", () => {
    const invite = result.messages.find((m) => m.text.includes("초대했습니다"));
    expect(invite).toBeDefined();
    expect(classify(invite!.text, invite!.speaker)).toBe(Kind.SystemMember);
  });

  it("assigns every named speaker at least one message", () => {
    expect(bySpeaker("가온").length).toBeGreaterThan(0);
    expect(bySpeaker("나린").length).toBeGreaterThan(0);
  });

  it("reads 오전/오후 correctly, including noon and midnight", () => {
    const midnight = result.messages.find((m) => m.text === "잘자")!;
    const noon = result.messages.find((m) => m.text === "정오다")!;
    expect(new Date(midnight.ts).getHours()).toBe(0);
    expect(new Date(noon.ts).getHours()).toBe(12);
  });

  it("orders a midnight crossing forward in time", () => {
    // v1 computed gaps as minute-of-day, so this pair came out negative and was
    // clamped to 0 while still counting as a reply.
    const before = result.messages.find((m) => m.text === "자러간다")!;
    const after = result.messages.find((m) => m.text === "잘자")!;
    expect(after.ts - before.ts).toBeGreaterThan(0);
    expect(after.ts - before.ts).toBeLessThan(60 * 60 * 1000);
  });

  it("skips almost nothing", () => {
    expect(result.skippedLines).toBeLessThanOrEqual(1);
  });
});

describe("classification", () => {
  it("recognises multi-photo placeholders", () => {
    // v1 matched only the exact token "사진", so "사진 3장" was invisible.
    expect(classify("사진 3장", "가온")).toBe(Kind.Photo);
    expect(classify("사진", "가온")).toBe(Kind.Photo);
    expect(classify("동영상 2개", "가온")).toBe(Kind.Video);
  });

  it("does not treat a sentence mentioning 사진 as a photo", () => {
    // v1's token match made this a shared photo.
    expect(classify("사진 어때여", "가온")).toBe(Kind.Text);
    expect(classify("이 사진 진짜 잘 나왔다", "가온")).toBe(Kind.Text);
  });

  it("separates files, maps, deletions and pure links", () => {
    expect(classify("파일: report.pdf (2.1MB)", "가온")).toBe(Kind.File);
    expect(classify("지도: 서울역", "가온")).toBe(Kind.Map);
    expect(classify("삭제된 메시지입니다.", "가온")).toBe(Kind.Deleted);
    expect(classify("https://example.com/a/b", "가온")).toBe(Kind.Link);
    expect(classify("이거 봐 https://example.com/a/b 대박", "가온")).toBe(Kind.Text);
  });

  it("treats an authorless line as a system message", () => {
    expect(classify("가온님이 들어왔습니다.", null)).toBe(Kind.SystemMember);
    expect(classify("채팅방 관리자가 메시지를 가렸습니다.", null)).toBe(Kind.SystemNotice);
  });

  it("extracts link domains", () => {
    expect(extractDomains("보셈 https://www.youtube.com/watch?v=1 그리고 naver.com")).toEqual([
      "youtube.com",
    ]);
    expect(extractDomains("www.google.com/search?q=1")).toEqual(["google.com"]);
  });
});

describe("corpus", () => {
  const result = parseWithFormat(ANDROID, "android");
  const corpus = buildCorpus([result], { roomId: "r1", roomName: "테스트방" });

  it("stores every message", () => {
    expect(corpus.n).toBe(result.messages.length);
  });

  it("round-trips message text through the blob", () => {
    for (let i = 0; i < corpus.n; i++) {
      expect(messageText(corpus, i)).toBe(result.messages[i].text);
    }
  });

  it("indexes speakers without a linear scan", () => {
    expect(corpus.speakers).toContain("가온");
    expect(corpus.speakers).toContain("나린");
    expect(corpus.speakers).toContain("다솜");
    expect(corpus.speakers).not.toContain(null);
  });

  it("marks authorless system lines with the sentinel", () => {
    const invite = [...corpus.speaker].findIndex((s) => s === NO_SPEAKER);
    expect(invite).toBeGreaterThanOrEqual(0);
    expect(messageText(corpus, invite)).toContain("초대했습니다");
  });

  it("keeps timestamps sorted", () => {
    for (let i = 1; i < corpus.n; i++) {
      expect(corpus.ts[i]).toBeGreaterThanOrEqual(corpus.ts[i - 1]);
    }
  });
});

describe("room name", () => {
  it("reads the title line of a txt export", () => {
    expect(parseWithFormat(ANDROID, "android").roomName).toBe("테스트방");
  });

  it("falls back to a cleaned filename", () => {
    expect(roomNameFromFilename("KakaoTalkChats_친구들.txt")).toBe("친구들");
    expect(roomNameFromFilename("친구들 님과 카카오톡 대화.txt")).toBe("친구들");
  });
});
