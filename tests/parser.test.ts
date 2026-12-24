import { describe, expect, it } from "vitest";
import { ANDROID, CSV, IOS, PC_TXT } from "./fixtures";
import {
  buildCorpus,
  classify,
  detectFormat,
  extendCorpus,
  extractDomains,
  Kind,
  messageText,
  NO_SPEAKER,
  parseAuto,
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

  it("treats a member event filed under its author as a system message", () => {
    const many = Array.from({ length: 40 }, (_, i) => `참가자${i}님`).join(", ");
    for (const text of [
      "가온 invited 다솜 and 나린.",
      "가온  invited 나린  and 다솜 .",
      "가온 left.",
      "가온 joined this chatroom.",
      "가온님이 다솜님과 나린님을 초대했습니다.",
      `가온님이 ${many}을 초대했습니다.`,
      "가온님이 나갔습니다.",
    ]) {
      expect(classify(text, "가온"), text).toBe(Kind.SystemMember);
    }
    for (const text of ["I left.", "다솜 invited me.", "가온 left his bag here", "가온 왔다"]) {
      expect(classify(text, "가온"), text).toBe(Kind.Text);
    }
  });

  it("treats an authorless line as a system message", () => {
    expect(classify("가온님이 들어왔습니다.", null)).toBe(Kind.SystemMember);
    expect(classify("채팅방 관리자가 메시지를 가렸습니다.", null)).toBe(Kind.SystemNotice);
  });

  it("treats a notice under somebody's name as one only when it is said in full", () => {
    for (const text of ["채팅방 관리자가 메시지를 가렸습니다.", "가온님이 방장이 되었습니다.", "공지가 등록되었습니다."]) {
      expect(classify(text, "가온"), text).toBe(Kind.SystemNotice);
    }
    for (const text of [
      "오픈채팅방 링크 공유합니다.",
      "방장이 바뀌면 좋겠습니다.",
      "공지사항이 올라왔습니다",
      "운영정책 좀 읽어 주시기 바랍니다.",
      "방장이 afk",
      "오픈채팅방 link",
    ]) {
      expect(classify(text, "가온"), text).toBe(Kind.Text);
    }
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

describe("export variants", () => {
  const speech = (text: string) =>
    parseAuto(text).messages.map((m) => [m.speaker, m.text, new Date(m.ts).getHours()]);

  it("reads a phone set to the 24-hour clock", () => {
    const line = (h: string) => `2026. 5. 1. ${h}, 가온 : 안녕`;
    expect(speech(["09:05", "19:05", "00:05"].map(line).join("\n"))).toEqual([
      ["가온", "안녕", 9],
      ["가온", "안녕", 19],
      ["가온", "안녕", 0],
    ]);
  });

  it("does not weld an iPhone's join notice or day line onto the message above", () => {
    const text = [
      "2026년 5월 1일 금요일",
      "2026. 5. 1. 오후 8:00, 가온 : 안녕",
      "2026. 5. 1. 오후 8:01: 윤아님이 들어왔습니다.",
      "2026. 5. 1. 오후 8:02, 윤아 : 반가워",
      "2026년 5월 2일 토요일",
      "2026. 5. 2. 오전 8:02, 가온 : 응",
    ].join("\n");
    expect(speech(text).map((m) => m.slice(0, 2))).toEqual([
      ["가온", "안녕"],
      [null, "윤아님이 들어왔습니다."],
      ["윤아", "반가워"],
      ["가온", "응"],
    ]);
  });

  it("counts an overlapping re-export once", () => {
    const at = (m: number, text: string) => `2026. 5. 1. 오후 8:0${m}, 가온 : ${text}`;
    const first = [at(0, "하나"), at(1, "ㅋㅋ"), at(1, "ㅋㅋ"), at(2, "둘")].join("\n");
    const second = [at(1, "ㅋㅋ"), at(1, "ㅋㅋ"), at(2, "둘"), at(3, "셋")].join("\n");
    const corpus = buildCorpus([parseAuto(first), parseAuto(second)], { roomId: "r", roomName: "r" });
    expect(Array.from({ length: corpus.n }, (_, i) => messageText(corpus, i))).toEqual([
      "하나", "ㅋㅋ", "ㅋㅋ", "둘", "셋",
    ]);
  });

  it("adds a later export to a saved room, keeping old messages and speaker indices", () => {
    const at = (m: number, name: string, text: string) => `2026. 5. 1. 오후 8:0${m}, ${name} : ${text}`;
    const base = buildCorpus(
      [parseAuto([at(1, "가온", "하나"), at(2, "윤아", "둘"), at(3, "가온", "ㅋㅋ")].join("\n"))],
      { roomId: "saved", roomName: "우리 방" },
    );
    const later = parseAuto([at(2, "윤아", "둘"), at(3, "가온", "ㅋㅋ"), at(3, "가온", "ㅋㅋ"), at(4, "새봄", "셋")].join("\n"));
    const { corpus, added, overlap } = extendCorpus(base, [later]);
    expect(Array.from({ length: corpus.n }, (_, i) => messageText(corpus, i))).toEqual(["하나", "둘", "ㅋㅋ", "ㅋㅋ", "셋"]);
    expect(corpus.speakers).toEqual(["가온", "윤아", "새봄"]);
    expect([corpus.roomId, corpus.roomName, added, overlap]).toEqual(["saved", "우리 방", 2, 2]);
    expect(extendCorpus(corpus, [later]).added).toBe(0);
  });

  it("keeps the saved speaker order when a CSV with seconds is read before it", () => {
    const base = buildCorpus([parseAuto(ANDROID)], { roomId: "r", roomName: "r" });
    const { corpus } = extendCorpus(base, [parseAuto(CSV)]);
    expect(corpus.speakers.slice(0, base.speakers.length)).toEqual(base.speakers);
  });

  it("does not take a sentence about gifts or open chats for the app's own line", () => {
    expect(classify("카톡 선물하기로 보낼게", "가온")).toBe(Kind.Text);
    expect(classify("오픈채팅방 들어와", "가온")).toBe(Kind.Text);
  });
});

describe("CSV lines that only look like records", () => {
  const parse = (body: string) => parseWithFormat(`Date,User,Message\n${body}`, "csv").messages;

  it("keeps a time and a comma inside a message", () => {
    const messages = parse(`2024-01-01 09:00:00,"가온","일정
2024-01-02 12:00:00,회의
2024-01-03 12:00:00,회의,3층
2024-01-01 09:01:00,"나린","응`);
    expect(messages.map((m) => m.speaker)).toEqual(["가온", "나린"]);
    expect(messages[0].text).toBe("일정\n2024-01-02 12:00:00,회의\n2024-01-03 12:00:00,회의,3층");
  });

  it("still reads records without quotes, and events with no name", () => {
    expect(parse("2024-01-01 09:00:00,가온,안녕, 반가워\n2024-01-01 09:01:00,나린,응").map((m) => m.text)).toEqual(["안녕, 반가워", "응"]);
    const messages = parse(`2024-01-01 09:00:00,,"가온님이 들어왔습니다."\n2024-01-01 09:01:00,"가온","안녕\n2024-01-01 09:02:00,"","나린님이 들어왔습니다."`);
    expect(messages.map((m) => m.speaker)).toEqual([null, "가온", null]);
  });

  it("dates a deleted message at the top by the first record", () => {
    const messages = parse(`,"","The message has been deleted."\n2024-01-01 09:00:00,"가온","안녕`);
    expect(messages).toHaveLength(2);
    expect(messages[0].ts).toBe(messages[1].ts);
  });
});

describe("a very short export", () => {
  it("is recognised by its title block", () => {
    const text = ["가온 님과 카카오톡 대화", "저장한 날짜 : 2024-03-04 22:35:19", "--------------- 2024년 3월 4일 월요일 ---------------", "[가온] [오후 9:05] 목록", "하나", "둘", "셋"].join("\n");
    expect(detectFormat(text)?.format).toBe("pc-txt");
    expect(parseWithFormat(text, "pc-txt").messages).toHaveLength(1);
  });
});
