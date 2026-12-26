import { describe, expect, it } from "vitest";
import {
  analyzeExpressions,
  analyzeMoments,
  buildReport,
  buildView,
  createRuleTokenizer,
  EXPRESSIONS,
  findSessions,
  fullRange,
  type ExpressionId,
} from "../src/analysis";
import type { Corpus } from "../src/parser";
import { corpusOf } from "./helpers";

const PEOPLE = ["가온", "나린", "다솜"];

/** `[day, "HH:MM", speaker index, text]`, day 1 being 2024-03-01. */
function room(lines: Array<[number, string, number, string]>): Corpus {
  // Everyone is introduced in a fixed order, so indices match PEOPLE.
  const intro = PEOPLE.map((speaker) => ({
    ts: new Date(2024, 1, 1).getTime(),
    speaker,
    text: `${speaker}님이 들어왔습니다.`,
  }));
  const messages = lines.map(([day, at, who, text]) => {
    const [h, m] = at.split(":").map(Number);
    return { ts: new Date(2024, 2, day, h, m).getTime(), speaker: PEOPLE[who], text };
  });
  return corpusOf([...intro, ...messages]);
}

const momentsOf = (corpus: Corpus) => {
  const view = buildView(corpus, fullRange(corpus));
  return analyzeMoments(view, findSessions(view), PEOPLE.length);
};

describe("moments", () => {
  it("quotes the first thing said, not a photo", () => {
    const m = momentsOf(
      room([
        [1, "09:00", 0, "사진"],
        [1, "09:01", 1, "안녕"],
      ]),
    );
    expect(m.first).toMatchObject({ speaker: 1, text: "안녕" });
  });

  it("does not take a held-down key for the longest message", () => {
    const m = momentsOf(
      room([
        [1, "09:00", 0, "ㅋ".repeat(90)],
        [1, "09:01", 1, "내일 아침 아홉 시에 만나자"],
      ]),
    );
    expect(m.longestMessage).toMatchObject({ speaker: 1, length: 15 });
  });

  it("finds the longest run by one person, and a lull ends it", () => {
    const m = momentsOf(
      room([
        [1, "09:00", 0, "하나"],
        [1, "09:01", 0, "둘"],
        [1, "12:00", 0, "셋"],
        [1, "12:01", 1, "넷"],
      ]),
    );
    expect(m.monologue).toMatchObject({ speaker: 0, count: 2 });
  });

  it("measures attendance, streaks and absences per person", () => {
    const m = momentsOf(
      room([
        [1, "09:00", 0, "하나"],
        [1, "09:01", 1, "둘"],
        [2, "09:00", 0, "셋"],
        [3, "09:00", 0, "넷"],
        [8, "09:00", 0, "다섯"],
      ]),
    );
    expect(m.attendance[0].days).toBe(4);
    expect(m.attendance[0].streak?.days).toBe(3);
    expect(m.attendance[0].absence?.days).toBe(4);
    expect(m.attendance[1]).toMatchObject({ days: 1, absence: null });
    expect(m.attendance[2]).toEqual({ days: 0, streak: null, absence: null });
    expect([...m.icebreaks]).toEqual([1, 0, 0]);
  });

  it("names nobody the top of a tied day", () => {
    const m = momentsOf(
      room([
        [1, "09:00", 0, "하나"],
        [1, "09:01", 1, "둘"],
        [2, "09:00", 1, "셋"],
      ]),
    );
    expect([...m.dayTops]).toEqual([0, 1, 0]);
  });

  it("lets a night run past midnight", () => {
    const m = momentsOf(
      room([
        [1, "22:00", 0, "하나"],
        [2, "02:30", 1, "둘"],
        [2, "02:40", 1, "셋"],
        [2, "09:00", 2, "넷"],
      ]),
    );
    expect([...m.dayFirsts]).toEqual([1, 0, 1]);
    expect([...m.dayLasts]).toEqual([0, 1, 1]);
    expect([...m.lateNights]).toEqual([0, 1, 0]);
  });

  it("counts an echo once however long it is, and ignores shared laughter", () => {
    const m = momentsOf(
      room([
        [1, "09:00", 0, "가자"],
        [1, "09:00", 1, "가자"],
        [1, "09:01", 1, "가자"],
        [1, "09:01", 2, "가자"],
        [1, "09:02", 0, "ㅋㅋㅋ"],
        [1, "09:02", 1, "ㅋㅋㅋ"],
        [1, "09:03", 0, "혼잣말"],
        [1, "09:03", 0, "혼잣말"],
      ]),
    );
    expect(m.echoes.chains).toBe(1);
    expect(m.echoes.longest).toMatchObject({ text: "가자", people: 3 });
    expect([...m.echoes.joined]).toEqual([0, 1, 1]);
  });

  it("collects whole-message habits, prefering what is one's own", () => {
    const lines: Array<[number, string, number, string]> = [];
    for (let k = 0; k < 12; k++) lines.push([1, `10:${10 + k}`, k % 2, "그래"]);
    for (let k = 0; k < 6; k++) lines.push([1, `11:${10 + k}`, 0, k % 2 === 0 ? "인정ㅋㅋ" : "인정!"]);
    const m = momentsOf(room(lines));
    expect(m.habits[0][0]).toEqual({ text: "인정", count: 6 });
    expect(m.habits[1]).toEqual([{ text: "그래", count: 6 }]);
  });

  it("reads mentions, longest name first", () => {
    const messages = ["김서", "김서연", "이준"].map((speaker, k) => ({
      ts: new Date(2024, 2, 1, 9, k).getTime(),
      speaker,
      text: "안녕",
    }));
    messages.push({ ts: new Date(2024, 2, 1, 9, 5).getTime(), speaker: "이준", text: "@김서연 어디야" });
    const corpus = corpusOf(messages);
    const m = momentsOf(corpus);
    expect(m.mentionTotal).toBe(1);
    expect([...m.mentioned]).toEqual([0, 1, 0]);
  });

  it("separates calls placed, missed and their length", () => {
    const m = momentsOf(
      room([
        [1, "09:00", 0, "보이스톡 해요"],
        [1, "09:10", 0, "보이스톡 종료 10:05"],
        [1, "10:00", 1, "페이스톡 해요"],
        [1, "10:01", 1, "페이스톡 부재중"],
        [1, "10:02", 1, "음성메시지"],
      ]),
    );
    expect(m.calls).toMatchObject({ total: 2, missed: 1, totalMs: 605_000, longestMs: 605_000 });
    expect([...m.calls.placed]).toEqual([1, 1, 0]);
  });

  it("notices the question a conversation ended on, and the second message nobody asked for", () => {
    const m = momentsOf(
      room([
        [1, "09:00", 0, "뭐해"],
        [1, "09:15", 0, "자?ㅋㅋ"],
        [1, "15:00", 1, "일어났어"],
      ]),
    );
    expect([...m.nudges]).toEqual([1, 0, 0]);
    expect([...m.unanswered]).toEqual([1, 0, 0]);
  });

  it("survives a range with nothing in it", () => {
    const corpus = room([[1, "09:00", 0, "하나"]]);
    const view = buildView(corpus, { from: 0, to: 1 });
    const m = analyzeMoments(view, findSessions(view), PEOPLE.length);
    expect(m).toMatchObject({ first: null, monologue: null, longestSession: null, busiestHour: null, milestones: [] });
    expect(analyzeExpressions(view, PEOPLE.length).months).toEqual([]);
    expect(() => buildReport(corpus, { range: { from: 0, to: 1 }, tokenizer: createRuleTokenizer() })).not.toThrow();
  });
});

describe("expressions", () => {
  const has = (id: ExpressionId, text: string) => EXPRESSIONS.find((e) => e.id === id)!.test.test(text);

  it("recognises how a feeling is written in chat", () => {
    expect(has("thanks", "ㄱㅅㄱㅅ")).toBe(true);
    expect(has("sorry", "헉 미안")).toBe(true);
    expect(has("surprise", "헐 뭐야")).toBe(true);
    expect(has("love", "(하트)")).toBe(true);
    expect(has("tired", "아 졸려")).toBe(true);
  });

  it("does not mistake ordinary words for one", () => {
    expect(has("surprise", "헐값에 샀어")).toBe(false);
    expect(has("annoyed", "화분 샀어")).toBe(false);
    expect(has("annoyed", "전화나 해")).toBe(false);
    expect(has("annoyed", "진짜 화난다")).toBe(true);
    expect(has("love", "영화 보고 싶다")).toBe(false);
    expect(has("tired", "지친구 데려와")).toBe(false);
  });

  it("counts messages, not occurrences, by person and by month", () => {
    const corpus = room([
      [1, "09:00", 0, "고마워 고마워"],
      [1, "09:01", 1, "감사"],
      [40, "09:00", 1, "감사합니다"],
      [40, "09:01", 1, "사진"],
    ]);
    const r = analyzeExpressions(buildView(corpus, fullRange(corpus)), 3);
    const e = EXPRESSIONS.findIndex((x) => x.id === "thanks");
    expect([...r.counts.subarray(e * 3, e * 3 + 3)]).toEqual([1, 2, 0]);
    expect(r.months.length).toBe(2);
    expect(r.byMonth[e]).toBe(2);
    expect([...r.texts]).toEqual([1, 2, 0]);
  });
});
