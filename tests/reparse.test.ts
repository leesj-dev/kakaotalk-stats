import { describe, expect, it } from "vitest";
import { buildRoster } from "../src/analysis/view";
import {
  buildCorpus,
  extendCorpus,
  messagesOf,
  parseWithFormat,
  reparse,
  replaceCorpus,
  supersedes,
  type ParseResult,
  type RawMessage,
} from "../src/parser";
import { ANDROID, CSV } from "./fixtures";

const bufferOf = (text: string) => new TextEncoder().encode(text).buffer;
const opts = { roomId: "r", roomName: "내가 지은 이름" };
const at = (day: number, minute: number) => new Date(2024, 2, day, 9, minute).getTime();
const result = (messages: RawMessage[], format: ParseResult["format"] = "android"): ParseResult => ({
  format,
  roomName: null,
  messages,
  skippedLines: 0,
});
const say = (day: number, minute: number, text: string, speaker = "가온"): RawMessage => ({
  ts: at(day, minute),
  speaker,
  text,
});

describe("reading a saved room again", () => {
  /** What an older parser might have made of the file: a wrong name, a lost line, another order of people. */
  const old = buildCorpus([result([say(4, 5, "안녕", "나린"), say(4, 7, "잘못 읽은 줄", "가온 :")])], opts);

  it("takes the messages from the file and keeps the room's own name and people", () => {
    const fresh = reparse(old, [{ buffer: bufferOf(ANDROID) }])!;
    const straight = buildCorpus([parseWithFormat(ANDROID, "android")], opts);
    expect(messagesOf(fresh)).toEqual(messagesOf(straight));
    expect(fresh.roomName).toBe("내가 지은 이름");
    expect(fresh.speakers.slice(0, 2)).toEqual(["나린", "가온 :"]);
    // The misread name keeps its index but is not one of the people.
    expect(
      buildRoster(fresh)
        .order.map((s) => fresh.speakers[s])
        .sort(),
    ).toEqual(["가온", "나린", "다솜"]);
  });

  it("counts messages in two overlapping files once", () => {
    const fresh = reparse(old, [{ buffer: bufferOf(ANDROID) }, { buffer: bufferOf(ANDROID) }])!;
    expect(fresh.n).toBe(parseWithFormat(ANDROID, "android").messages.length);
  });

  it("leaves the room alone when a file cannot be read", () => {
    expect(reparse(old, [{ buffer: bufferOf("아무 형식도 아닌 글") }])).toBeNull();
    expect(reparse(old, [])).toBeNull();
  });
});

describe("files given again for a room an older parser read", () => {
  const before = buildCorpus(
    [result([say(1, 0, "예전 말"), say(4, 0, "하나"), say(4, 1, "둘"), say(4, 2, "셋\n나린님이 나갔습니다.")])],
    opts,
  );
  const again = result([
    say(4, 0, "하나"),
    say(4, 1, "둘"),
    say(4, 2, "셋"),
    { ts: at(4, 2), speaker: null, text: "나린님이 나갔습니다." },
    say(5, 0, "넷"),
  ]);

  it("replaces their days without keeping both readings, and keeps the days before", () => {
    const { corpus, replaced, complete } = replaceCorpus(before, [again])!;
    expect(messagesOf(corpus).map((m) => m.text)).toEqual([
      "예전 말",
      "하나",
      "둘",
      "셋",
      "나린님이 나갔습니다.",
      "넷",
    ]);
    expect(replaced).toBe(3);
    expect(complete).toBe(false);
    // What a plain merge would have done.
    expect(extendCorpus(before, [again]).corpus.n).toBe(7);
  });

  it("does not replace a room with another room's file", () => {
    expect(replaceCorpus(before, [result([say(4, 0, "하나"), say(4, 1, "딴말"), say(4, 2, "딴 방")])])).toBeNull();
    expect(replaceCorpus(before, [result([say(9, 0, "나중 말")])])).toBeNull();
  });
});

describe("files merged into a room", () => {
  const second = (s: number, text: string, speaker = "가온"): RawMessage => ({
    ts: at(4, 0) + s * 1000,
    speaker,
    text,
  });
  const texts = (corpus: Parameters<typeof messagesOf>[0]) => messagesOf(corpus).map((m) => m.text);

  it("keep two messages of one minute that only the CSVs tell apart", () => {
    const base = buildCorpus([result([say(3, 0, "이전", "나린"), say(4, 0, "ㅋㅋ")])], opts);
    const csvs = [result([second(1, "ㅋㅋ")], "csv"), result([second(55, "ㅋㅋ")], "csv")];
    const { corpus, added, overlap } = extendCorpus(base, csvs);
    expect(texts(corpus)).toEqual(["이전", "ㅋㅋ", "ㅋㅋ"]);
    expect(added).toBe(1);
    // 이전 is in neither CSV.
    expect(supersedes(base, csvs, overlap)).toBe(false);

    // The same one at a time, when the room already has seconds on some.
    const first = extendCorpus(base, [csvs[0]]).corpus;
    expect(texts(first)).toEqual(["이전", "ㅋㅋ"]);
    expect(texts(extendCorpus(first, [csvs[1]]).corpus)).toEqual(["이전", "ㅋㅋ", "ㅋㅋ"]);
  });

  it("add nothing when given again, whatever they were", () => {
    const txt = result([say(4, 0, "ㅋㅋ"), say(4, 0, "ㅋㅋ"), say(4, 0, "응", "나린"), say(4, 1, "둘")]);
    const csv = result([second(0, "ㅋㅋ"), second(30, "응", "나린"), second(60, "둘")], "csv");
    const room = buildCorpus([txt, csv], opts);
    expect(room.n).toBe(4);
    for (const again of [[txt], [csv], [csv, txt]]) expect(extendCorpus(room, again).added).toBe(0);
  });

  it("keep the order of messages with the same time", () => {
    const [one, two, three] = [say(4, 0, "1"), say(4, 0, "2"), say(4, 0, "3")];
    const part = buildCorpus([result([two, three])], opts);
    expect(texts(extendCorpus(part, [result([one, two, three])]).corpus)).toEqual(["1", "2", "3"]);
    const head = buildCorpus([result([one, two])], opts);
    expect(texts(extendCorpus(head, [result([two, three])]).corpus)).toEqual(["1", "2", "3"]);
  });

  it("do not replace what was said before a CSV starts, in the same minute", () => {
    const base = buildCorpus([result([second(1, "처음"), second(55, "마지막")], "csv")], opts);
    const { corpus, replaced, complete } = replaceCorpus(base, [result([second(55, "마지막")], "csv")])!;
    expect(texts(corpus)).toEqual(["처음", "마지막"]);
    expect(replaced).toBe(1);
    expect(complete).toBe(false);
  });
});

describe("the files kept with a room", () => {
  it("are dropped only for files that hold everything they did", () => {
    const base = buildCorpus([parseWithFormat(CSV, "csv")], opts);
    const same = parseWithFormat(CSV, "csv");
    expect(supersedes(base, [same], extendCorpus(base, [same]).overlap)).toBe(true);

    const part = { ...same, messages: same.messages.slice(1) };
    expect(supersedes(base, [part], extendCorpus(base, [part]).overlap)).toBe(false);

    // A txt of the same chat has every message but not the seconds.
    const txt = result(same.messages.map((m) => ({ ...m, ts: Math.floor(m.ts / 60_000) * 60_000 })));
    expect(supersedes(base, [txt], extendCorpus(base, [txt]).overlap)).toBe(false);
  });
});
