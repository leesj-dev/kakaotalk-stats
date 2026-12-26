import { describe, expect, it } from "vitest";
import {
  buildCorpus,
  classify,
  detectFormat,
  extendCorpus,
  extractDomains,
  Kind,
  messageText,
  NO_SPEAKER,
  parseWithFormat,
  roomNameFromFilename,
  type SourceFormat,
} from "../src/parser";
import { ANDROID, CSV, IOS, PC_TXT } from "./fixtures";
import { parseAuto } from "./helpers";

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
    expect(result.messages.some((m) => m.text === "안녕, 오늘 뭐해?")).toBe(true);
  });

  it("keeps a message containing ' : ' intact", () => {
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
    expect(classify("사진 3장", "가온")).toBe(Kind.Photo);
    expect(classify("사진", "가온")).toBe(Kind.Photo);
    expect(classify("동영상 2개", "가온")).toBe(Kind.Video);
  });

  it("does not treat a sentence mentioning 사진 as a photo", () => {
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
    for (const text of [
      "채팅방 관리자가 메시지를 가렸습니다.",
      "가온님이 방장이 되었습니다.",
      "공지가 등록되었습니다.",
    ]) {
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
    expect(extractDomains("보셈 https://www.youtube.com/watch?v=1 그리고 naver.com")).toEqual(["youtube.com"]);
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
  const speech = (text: string) => parseAuto(text).messages.map((m) => [m.speaker, m.text, new Date(m.ts).getHours()]);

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
      "하나",
      "ㅋㅋ",
      "ㅋㅋ",
      "둘",
      "셋",
    ]);
  });

  it("adds a later export to a saved room, keeping old messages and speaker indices", () => {
    const at = (m: number, name: string, text: string) => `2026. 5. 1. 오후 8:0${m}, ${name} : ${text}`;
    const base = buildCorpus(
      [parseAuto([at(1, "가온", "하나"), at(2, "윤아", "둘"), at(3, "가온", "ㅋㅋ")].join("\n"))],
      { roomId: "saved", roomName: "우리 방" },
    );
    const later = parseAuto(
      [at(2, "윤아", "둘"), at(3, "가온", "ㅋㅋ"), at(3, "가온", "ㅋㅋ"), at(4, "새봄", "셋")].join("\n"),
    );
    const { corpus, added, overlap } = extendCorpus(base, [later]);
    expect(Array.from({ length: corpus.n }, (_, i) => messageText(corpus, i))).toEqual([
      "하나",
      "둘",
      "ㅋㅋ",
      "ㅋㅋ",
      "셋",
    ]);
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
    expect(parse("2024-01-01 09:00:00,가온,안녕, 반가워\n2024-01-01 09:01:00,나린,응").map((m) => m.text)).toEqual([
      "안녕, 반가워",
      "응",
    ]);
    const messages = parse(
      `2024-01-01 09:00:00,,"가온님이 들어왔습니다."\n2024-01-01 09:01:00,"가온","안녕\n2024-01-01 09:02:00,"","나린님이 들어왔습니다."`,
    );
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
    const text = [
      "가온 님과 카카오톡 대화",
      "저장한 날짜 : 2024-03-04 22:35:19",
      "--------------- 2024년 3월 4일 월요일 ---------------",
      "[가온] [오후 9:05] 목록",
      "하나",
      "둘",
      "셋",
    ].join("\n");
    expect(detectFormat(text)?.format).toBe("pc-txt");
    expect(parseWithFormat(text, "pc-txt").messages).toHaveLength(1);
  });
});

describe("an English-language Windows export", () => {
  // CRLF between messages, a bare LF inside one, and no header on a deletion.
  const text = [
    "테스트방 님과 카카오톡 대화",
    "저장한 날짜 : 2026-11-07 22:47:17",
    "",
    "--------------- Monday, March 25, 2024 ---------------",
    "가온님이 나린님, 다솜님을 초대했습니다.",
    "[가온] [21:49] 첫 줄\n둘째 줄",
    "메시지가 삭제되었습니다.",
    "메시지가 삭제되었습니다.",
    "[나린] [21:50] 라이브톡 시작",
    "[나린] [21:51] 공지\n팀장님이 기능을 추가했습니다.",
    "가온님이 ChatGPT을 추가했습니다.",
    "[ChatGPT] [21:52] 안녕하세요",
    "--------------- Tuesday, March 26, 2024 ---------------",
    "메시지가 삭제되었습니다.",
    "[다솜] [00:03] 잘자",
    "",
  ].join("\r\n");
  const result = parseWithFormat(text, "pc-txt");
  const kinds = result.messages.map((m) => classify(m.text, m.speaker));

  it("is detected and read without leftovers", () => {
    expect(detectFormat(text)?.format).toBe("pc-txt");
    expect(result.skippedLines).toBe(0);
    expect(result.messages.at(-1)).toEqual({
      ts: new Date(2024, 2, 26, 0, 3).getTime(),
      speaker: "다솜",
      text: "잘자",
    });
  });

  it("keeps deleted messages apart from the message above", () => {
    expect(result.messages[1].text).toBe("첫 줄\n둘째 줄");
    expect(kinds.filter((k) => k === Kind.Deleted)).toHaveLength(3);
  });

  it("takes an added chatbot for an event, and only a chatbot", () => {
    expect(result.messages.find((m) => m.text === "가온님이 ChatGPT을 추가했습니다.")?.speaker).toBeNull();
    expect(result.messages.find((m) => m.text.startsWith("공지"))?.text).toBe("공지\n팀장님이 기능을 추가했습니다.");
  });

  it("counts the start of a live talk as a call", () => {
    expect(classify("라이브톡 시작", "나린")).toBe(Kind.Voice);
  });
});

/** One chat as each platform and language writes it. */
describe("one chat exported from every platform", () => {
  const NN = "\u202F";
  const crlf = (...lines: string[]) => [...lines, ""].join("\r\n");
  const EXPORTS: Array<[string, SourceFormat, string]> = [
    [
      "Android, English",
      "ios-en",
      crlf(
        "KakaoTalk Chats 테스트방 (3)",
        `Date Saved : December 26, 2026 at 3:24${NN}PM\n\n`,
        `March 25, 2024 at 9:49${NN}PM`,
        `March 25, 2024 at 9:49${NN}PM, 가온 invited 나린.`,
        `March 25, 2024 at 9:49${NN}PM, 가온 : 첫 줄\n둘째 줄`,
        "The message has been deleted.",
        `March 25, 2024 at 9:50${NN}PM, 나린 : Photo`,
        "",
        `March 26, 2024 at 12:03${NN}AM`,
        "The message has been deleted.",
        `March 26, 2024 at 12:04${NN}AM, 가온 : 잘자`,
      ),
    ],
    [
      "Android, Korean",
      "android",
      crlf(
        "테스트방 님과 카카오톡 대화",
        "저장한 날짜 : 2026년 12월 26일 오후 3:24",
        "",
        "2024년 3월 25일 오후 9:49",
        "2024년 3월 25일 오후 9:49, 가온님이 나린님을 초대했습니다.",
        "2024년 3월 25일 오후 9:49, 가온 : 첫 줄\n둘째 줄",
        "메시지가 삭제되었습니다.",
        "2024년 3월 25일 오후 9:50, 나린 : 사진",
        "",
        "2024년 3월 26일 오전 12:03",
        "메시지가 삭제되었습니다.",
        "2024년 3월 26일 오전 12:04, 가온 : 잘자",
      ),
    ],
    [
      "iPhone, English",
      "ios-en",
      crlf(
        "Talk_2026.12.26 15:23-1.txt",
        `Date Saved : Dec 26, 2026 at 3:23${NN}PM`,
        "",
        "",
        "",
        "Monday, March 25, 2024",
        `Mar 25, 2024 at 9:49${NN}PM: 가온 invited 나린.`,
        `Mar 25, 2024 at 9:49${NN}PM, 가온 : 첫 줄\n둘째 줄`,
        "The message has been deleted.",
        `Mar 25, 2024 at 9:50${NN}PM, 나린 : Photo`,
        "",
        "Tuesday, March 26, 2024",
        "The message has been deleted.",
        `Mar 26, 2024 at 12:04${NN}AM, 가온 : 잘자`,
      ),
    ],
    [
      "iPhone, Korean",
      "ios",
      crlf(
        "Talk_2026.12.26 15:23-1.txt",
        "저장한 날짜 : 2026. 12. 26. 오후 3:23",
        "",
        "",
        "",
        "2024년 3월 25일 월요일",
        "2024. 3. 25. 오후 9:49: 가온님이 나린님을 초대했습니다.",
        "2024. 3. 25. 오후 9:49, 가온 : 첫 줄\n둘째 줄",
        "메시지가 삭제되었습니다.",
        "2024. 3. 25. 오후 9:50, 나린 : 사진",
        "",
        "2024년 3월 26일 화요일",
        "메시지가 삭제되었습니다.",
        "2024. 3. 26. 오전 12:04, 가온 : 잘자",
      ),
    ],
    [
      "Windows, Korean",
      "pc-txt",
      crlf(
        "테스트방 님과 카카오톡 대화",
        "저장한 날짜 : 2026-12-26 15:23:00",
        "",
        "--------------- 2024년 3월 25일 월요일 ---------------",
        "가온님이 나린님을 초대했습니다.",
        "[가온] [오후 9:49] 첫 줄\n둘째 줄",
        "메시지가 삭제되었습니다.",
        "[나린] [오후 9:50] 사진",
        "--------------- 2024년 3월 26일 화요일 ---------------",
        "메시지가 삭제되었습니다.",
        "[가온] [오전 12:04] 잘자",
      ),
    ],
    [
      "macOS, English",
      "csv",
      [
        "Date,User,Message",
        '2024-03-25 21:49:01,"가온","가온 invited 나린."',
        '2024-03-25 21:49:02,"가온","첫 줄\n둘째 줄"',
        ',"","The message has been deleted."',
        '2024-03-25 21:50:00,"나린","Photo"',
        ',"","The message has been deleted."',
        '2024-03-26 00:04:00,"가온","잘자"',
        "",
      ].join("\r\n"),
    ],
  ];

  it.each(EXPORTS)("%s", (_name, format, text) => {
    expect(detectFormat(text)?.format).toBe(format);
    const result = parseWithFormat(text, format);
    expect(result.skippedLines).toBe(0);
    expect(result.messages.map((m) => classify(m.text, m.speaker))).toEqual([
      Kind.SystemMember,
      Kind.Text,
      Kind.Deleted,
      Kind.Photo,
      Kind.Deleted,
      Kind.Text,
    ]);
    const said = result.messages.filter((m) => classify(m.text, m.speaker) === Kind.Text);
    expect(said.map((m) => [m.speaker, m.text])).toEqual([
      ["가온", "첫 줄\n둘째 줄"],
      ["가온", "잘자"],
    ]);
    expect(Math.floor(said[1].ts / 60_000)).toBe(Math.floor(new Date(2024, 2, 26, 0, 4).getTime() / 60_000));
  });

  it("reads the room's name off an Android export in either language", () => {
    for (const [, format, text] of EXPORTS.slice(0, 2)) expect(parseWithFormat(text, format).roomName).toBe("테스트방");
  });

  it("keeps old chat pasted into a message inside it", () => {
    const lines = Array.from({ length: 200 }, (_, i) => `Mar 25, 2025 at 9:${10 + (i % 50)}${NN}PM, 가온 : 말 ${i}`);
    lines[100] += `\nJun 6, 2024 at 6:37${NN}PM, 나린 : 옛날 말`;
    const { messages } = parseWithFormat(crlf(...lines), "ios-en");
    expect(messages).toHaveLength(200);
    expect(messages[100].text).toContain("옛날 말");
    // Saved again with other line ends, the file no longer says which is which.
    expect(parseWithFormat(lines.join("\n"), "ios-en").messages).toHaveLength(201);
  });

  it("keeps a paste whole when it has line ends of its own", () => {
    const now = (text: string) => `May 8, 2025 at 8:32${NN}PM, 가온 : ${text}`;
    const old = (day: number, name: string) => `Jul ${day}, 2024 at 9:13${NN}PM, ${name} : 옛날 ${day}`;
    // The paste opens the message, and only CRLFs follow.
    const messages = parseWithFormat(
      crlf(now("앞"), now(old(1, "나린")), old(2, "다솜"), "이어서", old(3, "나린"), now("뒤"), now("끝")),
      "ios-en",
    ).messages;
    expect(messages.map((m) => m.speaker)).toEqual(["가온", "가온", "가온", "가온"]);
    expect(messages[1].text.split("\n")).toHaveLength(4);

    const ko = (when: string, text: string) => `${when}, 가온 : ${text}`;
    const [today, then] = ["2025. 5. 8. 오후 8:32", "2024. 7. 1. 오후 9:13"];
    expect(
      parseWithFormat(crlf(ko(today, ko(then, "하나")), ko(then, "둘"), ko(today, "뒤")), "ios").messages,
    ).toHaveLength(2);
  });

  it("still reads an older file put after a newer one", () => {
    const at = (year: number, text: string) => `Mar 25, ${year} at 9:49${NN}PM, 가온 : ${text}`;
    expect(
      parseWithFormat(crlf(at(2025, "새것"), at(2024, "옛것"), at(2024, "옛것 2"), at(2025, "또")), "ios-en").messages,
    ).toHaveLength(4);
    // Even right after a paste, when it has a header.
    const header = `Date Saved : Mar 26, 2024 at 9:49${NN}PM`;
    expect(parseWithFormat(crlf(at(2025, at(2023, "인용")), header, at(2024, "옛것")), "ios-en").messages).toHaveLength(
      2,
    );
  });

  it("leaves a time somebody typed in their message", () => {
    const text = crlf(`March 25, 2024 at 9:49${NN}PM, 가온 : 회의는`, `March 29, 2024 at 4:47${NN}PM`, "입니다");
    expect(parseWithFormat(text, "ios-en").messages[0].text.split("\n")).toHaveLength(3);
  });

  it("knows a call in English", () => {
    for (const t of [
      "Voice Memo",
      "Live Talk started",
      "Live Talk ended 00:48",
      "Missed Voice Call",
      "Cancelled Voice Call",
      "Missed Call",
    ]) {
      expect(classify(t, "가온")).toBe(Kind.Voice);
    }
  });
});
