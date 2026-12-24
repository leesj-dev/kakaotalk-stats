import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildReport, buildView, createTokenizer, fullRange, lookupWord, scan, type BuzzReport, type Report, type Tokenizer } from "../src/analysis";
import { buildCorpus, type Corpus, type RawMessage } from "../src/parser";

/**
 * A year of ordinary chatter with crazes planted at known months, so the answer
 * is known. v2 found none of the group's words here.
 */
const PEOPLE = ["가온", "나래", "다솜", "라온"];
const NOUNS = "학교 회사 점심 저녁 커피 버스 영화 게임 운동 과제 도서관 친구 날씨 주말 병원 치킨 노래 축구 신발 가방".split(" ");

interface Plant {
  forms: string[];
  /** months, inclusive */
  from: number;
  to: number;
  who?: string[];
}

function year(plants: Plant[], perMonth = 600): RawMessage[] {
  let seed = 11;
  const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)];

  const messages: RawMessage[] = [];
  for (let month = 0; month < 12; month++) {
    for (let k = 0; k < perMonth; k++) {
      const speaker = pick(PEOPLE);
      let text = pick([`${pick(NOUNS)} 가는 중`, `오늘 ${pick(NOUNS)} 어때`, "ㅋㅋㅋㅋ", "ㅇㅇ", `${pick(NOUNS)}에서 보자`]);
      for (const p of plants) {
        const active = month >= p.from && month <= p.to && (p.who ?? PEOPLE).includes(speaker);
        if (active && random() < 0.06) text = `${text} ${pick(p.forms)}`;
      }
      const ts = new Date(2025, month, 1 + Math.floor((k / perMonth) * 28), 12, k % 60).getTime();
      messages.push({ ts, speaker, text });
    }
  }
  return messages;
}

describe("buzzwords", () => {
  let tokenizer: Tokenizer;
  let corpus: Corpus;
  let report: Report;
  let buzz: BuzzReport;

  beforeAll(async () => {
    tokenizer = await createTokenizer();
    const messages = year([
      { forms: ["갓생", "갓생이네"], from: 9, to: 11 },
      { forms: ["폼 미쳤다", "폼미쳤다"], from: 4, to: 6 },
      { forms: ["럭키비키", "럭키비키잖아", "럭키비키네ㅋㅋ"], from: 1, to: 3 },
      { forms: ["ㅈㅂㅈㅇ"], from: 6, to: 8 },
      { forms: ["제주도", "제주도에서"], from: 5, to: 5 },
      { forms: ["뿌엥"], from: 7, to: 9, who: ["가온"] },
    ]);
    corpus = buildCorpus(
      [{ format: "android", roomName: "t", savedAt: null, messages, skippedLines: 0 }],
      { roomId: "t", roomName: "t" },
    );
    report = buildReport(corpus, { tokenizer });
    buzz = report.buzz!;
  });
  afterAll(() => tokenizer.release());

  const stems = (words: BuzzReport["past"]) => words.map((w) => w.stem).sort();

  it("names the keenest user in the chronicle, not the first", () => {
    const words = [...buzz.current, ...buzz.past];
    const told = report.chronicle.flatMap((e) => (e.kind === "buzz" ? [{ speaker: e.speaker, people: words.find((w) => w.word === e.word)!.people }] : []));
    expect(told.length).toBeGreaterThan(0);
    for (const { speaker, people } of told) {
      expect(people.find((p) => p.speaker === speaker)!.count).toBe(Math.max(...people.map((p) => p.count)));
    }
    expect(told.some(({ speaker, people }) => speaker !== people[0].speaker)).toBe(true);
  });

  it("finds words the dictionary lacks, including one that rose and died mid-range", () => {
    expect(buzz.current.map((w) => w.word)).toEqual(["갓생"]);
    expect(stems(buzz.past)).toEqual(["ㅈㅂㅈㅇ", "럭키비키", "폼미쳤다"].sort());
  });

  it("keeps an ordinary noun that spiked apart from the slang", () => {
    expect(stems(buzz.topics)).toEqual(["제주도"]);
  });

  it("does not call one person's pet phrase a craze", () => {
    expect([...buzz.current, ...buzz.past, ...buzz.topics].map((w) => w.stem)).not.toContain("뿌엥");
  });

  it("counts a new word whole in the word ranking", () => {
    // Untaught, the analyser returns nothing for 갓생 and 럭키 for 럭키비키.
    expect(tokenizer.nouns("갓생 산다")).toContain("갓생");
    expect(tokenizer.nouns("럭키비키잖아")).toContain("럭키비키");
  });

  it("ignores a spike that message volume explains", () => {
    expect(scan([2, 20, 2], [100, 1000, 100])?.score ?? 0).toBeLessThan(1);
    expect(scan([2, 20, 2], [400, 400, 400])!).toMatchObject({ since: 1, until: 1 });
  });

  it("adds up the same whether counted by person, by period or by spelling", () => {
    for (const w of [...buzz.current, ...buzz.past, ...buzz.topics]) {
      const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
      expect(sum(w.people.map((p) => p.count))).toBe(w.total);
      expect(sum(w.uses)).toBe(w.total);
      expect(sum(w.spellings.map((s) => s.count))).toBe(w.total);
      expect(w.people.map((p) => p.ts)).toEqual(w.people.map((p) => p.ts).sort((a, b) => a - b));
    }
  });

  it("looks a word up whatever its spacing, and leaves out excluded people", () => {
    const all = lookupWord(buildView(corpus, fullRange(corpus)), "폼 미쳤다").use;
    expect(all.total).toBe(lookupWord(buildView(corpus, fullRange(corpus)), "폼미쳤다").use.total);
    expect(all.total).toBeGreaterThan(20);
    const who = all.people[0].speaker;
    const rest = lookupWord(buildView(corpus, fullRange(corpus), new Set([who])), "폼 미쳤다").use;
    expect(rest.total).toBe(all.total - all.people[0].count);
    expect(lookupWord(buildView(corpus, fullRange(corpus)), "  ").use.total).toBe(0);
  });
});
