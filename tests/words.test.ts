import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildReport, createTokenizer, type Report, type Tokenizer } from "../src/analysis";
import { isPredicate, plainEndings } from "../src/analysis/endings";
import { pieces } from "../src/analysis/tokenize";
import { classify, Kind, parseWithFormat, type RawMessage } from "../src/parser";
import { corpusOf } from "./helpers";

describe("playful endings", () => {
  it("restores the spelling the analyser knows", () => {
    const pairs = [
      ["먹었어용", "먹었어요"],
      ["모르겠어염", "모르겠어요"],
      ["거에용", "거에요"],
      ["그렇군용", "그렇군요"],
      ["했죵", "했죠"],
      ["해보셩", "해보십시오"],
      ["하숑", "하십시오"],
      ["합니당", "합니다"],
      ["먹었당", "먹었다"],
      ["먹었징", "먹었지"],
      ["했는뎅", "했는데"],
      ["있슴", "있음"],
      ["수고하이소", "수고하십시오"],
      ["모시라카노", "뭐라고 하니"],
      ["처어어언재네요", "천재네요"],
    ];
    for (const [from, to] of pairs) expect(plainEndings(from)).toBe(to);
  });

  it("leaves nouns that end the same way alone", () => {
    const nouns =
      "어용 어용노조 내용 비용 이용 사용 허용 군용 해군용 영어용 유아용 샤워용 면세용 항해용 편지용 노래용 식당 신당 민주당 특징 상징 오뎅 곱셈 덧셈 홍삼 역삼 감염 구내염 참여 기여 가슴 빠숑 비숑 고온 실수도 수도권 무인가 분만 만원 중력";
    for (const noun of nouns.split(" ")) expect(plainEndings(noun)).toBe(noun);
  });

  it("knows a whole predicate from a noun", () => {
    for (const w of ["쉰났", "사야겠음", "없습니", "않습니까"]) expect(isPredicate(w)).toBe(true);
    for (const w of ["천재", "구라", "참여", "마음", "라고"]) expect(isPredicate(w)).toBe(false);
  });
});

describe("words of one room", () => {
  let tokenizer: Tokenizer;
  let report: Report;
  const of = (text: string) => [...tokenizer.nouns(text)];

  beforeAll(async () => {
    tokenizer = await createTokenizer();
    const lines = [
      "귀하는 어디",
      "귀하가 먼저",
      "귀하를 찾는 중",
      "귀하의 차례",
      "귀하에게 줬다",
      "비피는 왔나",
      "비피가 말했다",
      "비피를 봤다",
      "비피의 생각",
      "저장공간이 없다",
      "저장공간을 샀다",
      "저장공간은 넓다",
      "저장공간도 있다",
      "쉰기방기하네",
      "쉰기방기하군",
      "쉰기방기하다",
      "호무란이 나왔다",
      "호무란을 쳤다",
      "호무란은 처음",
      "호무란으로 끝",
      "호무란의 날",
      "좋아하네",
      "좋아하군",
      "좋아하다",
      "그러하네",
      "그러하군",
      "그러하다",
      "수고했어용",
      "수고하셩",
      "해보숑",
      "먹었어용",
      "오늘 간다",
      "무조건 가야지",
      "상황에서는 그렇다",
      "상황에서도 그렇다",
    ];
    const messages: RawMessage[] = Array.from({ length: lines.length * 12 }, (_, i) => ({
      ts: new Date(2026, 0, 1 + Math.floor(i / 8), 12, i % 60).getTime(),
      speaker: i % 5 < 3 ? "가온" : "나린",
      text: lines[i % lines.length],
    }));
    const corpus = corpusOf(messages);
    report = buildReport(corpus, { tokenizer });
  });
  afterAll(() => tokenizer.release());

  it("counts what the room says every day", () => {
    const top = new Map(report.words!.top.map((w) => [w.word, w.count]));
    expect(top.get("귀하")).toBe(60);
    expect(top.get("비피")).toBe(48);
    expect(top.get("저장공간")).toBe(48);
    expect(top.get("오늘")).toBe(12);
    expect(of("귀하죠.")).toEqual(["귀하"]);
    expect(of("쉰기방기하네용")).toEqual(["쉰기방기"]);
    expect(of("호무란이다")).toEqual(["호무란"]);
  });

  it("does not count endings and halves of words", () => {
    const top = report.words!.top.map((w) => w.word);
    for (const junk of ["어용", "하셩", "보숑", "피", "공간", "조건", "상황에서", "기방", "호무라", "좋아", "그러"])
      expect(top).not.toContain(junk);
    expect(of("어용 노조")).toEqual(["어용", "노조"]);
  });

  it("does not learn an ending as a word", () => {
    tokenizer.learn(["하셩", "이야", "번째", "상으로", "갓생"]);
    expect(of("수고하셩")).toEqual(["수고"]);
    expect(of("이야 좋다")).toEqual([]);
    expect(of("갓생 산다")).toContain("갓생");
  });

  it("puts a taught word back together once, and only where it was written as one", () => {
    tokenizer.learn(["국회의원", "저장공간", "비피", "비피시이오"]);
    expect(of("비피시이오는 비피")).toEqual(["비피시이오", "비피"]);
    expect(of("국회의원들이 국회의원에게")).toEqual(["국회의원", "국회의원"]);
    expect(of("국회 의원")).toEqual(["국회", "의원"]);
    expect(of("대부분의 부분")).toEqual(["부분"]);
  });

  it("still calls a joined pair of dictionary nouns ordinary", () => {
    tokenizer.learn(["가을야구", "갓생"]);
    expect(tokenizer.lexicon("가을야구")).toBe("noun");
    expect(tokenizer.lexicon("갓생")).toBe("new");
  });
});

describe("English placeholders in a CSV", () => {
  it("counts several photos as photos, whatever the case", () => {
    expect(classify("2 photos", "가온")).toBe(Kind.Photo);
    expect(classify("3 Photos", "가온")).toBe(Kind.Photo);
    expect(classify("2 videos", "가온")).toBe(Kind.Video);
    expect(classify("2 photos of us", "가온")).toBe(Kind.Text);
  });

  it("keeps a deleted message apart from the one above it", () => {
    const csv = `Date,User,Message
2026-01-01 10:00:00,"가온","안녕"
,"","The message has been deleted."
,"","The message has been deleted."
2026-01-01 10:01:00,"나린","Photo"
,"","The message has been deleted."
2026-01-01 10:02:00,"가온","첫 줄
,둘째 줄"
`;
    const { messages } = parseWithFormat(csv, "csv");
    expect(messages.map((m) => m.text)).toEqual([
      "안녕",
      "The message has been deleted.",
      "The message has been deleted.",
      "Photo",
      "The message has been deleted.",
      "첫 줄\n,둘째 줄",
    ]);
    expect(messages.map((m) => classify(m.text, m.speaker)).filter((k) => k === Kind.Deleted)).toHaveLength(3);
  });
});

describe("a very long message", () => {
  it("is cut after a line or a word, and nothing is lost", () => {
    const texts = [
      "학교에서 친구를 ".repeat(1000),
      "친구를 만났다\n".repeat(1000),
      "가".repeat(5000),
      `\n${"가".repeat(5000)}`,
      "짧은 말",
    ];
    for (const text of texts) {
      const parts = pieces(text);
      expect(parts.join("")).toBe(text);
      expect(Math.max(...parts.map((p) => p.length))).toBeLessThanOrEqual(1000);
    }
    expect(pieces(texts[0]).every((p) => p.endsWith(" "))).toBe(true);
    expect(pieces(texts[1]).every((p) => p.endsWith("\n") || p === "")).toBe(true);
  });

  it("does not hold up the analysis", { timeout: 60_000 }, async () => {
    const tokenizer = await createTokenizer();
    expect(tokenizer.mode).toBe("morph");
    // Read in one go, this took minutes.
    const nouns = tokenizer.nouns("학교에서 친구를 만났다 ".repeat(6000));
    tokenizer.release();
    expect(nouns.filter((n) => n === "학교")).toHaveLength(6000);
    expect(nouns.filter((n) => n === "친구")).toHaveLength(6000);
  });
});
