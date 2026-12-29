import { describe, expect, it } from "vitest";
import {
  analyzeMoments,
  awardTitles,
  balanceOf,
  buildReport,
  buildView,
  createRuleTokenizer,
  createTokenizer,
  findSessions,
  fullRange,
  memberEvent,
  normalizeForTokens,
  pairFloor,
  type SpeakerTraits,
} from "../src/analysis";
import { classify, Kind, type Corpus } from "../src/parser";
import { fastestReplier } from "../src/report/useSpeakers";
import { corpusOf, parseAuto } from "./helpers";

type Line = [ts: Date, speaker: string | null, text: string];
const at = (day: number, minute = 0) => new Date(2024, 0, day, 12, minute);

function roomOf(lines: Line[]): Corpus {
  const messages = lines.map(([ts, speaker, text]) => ({ ts: ts.getTime(), speaker, text }));
  return corpusOf(messages, "csv");
}
const report = (corpus: Corpus) => buildReport(corpus, { tokenizer: createRuleTokenizer() });

describe("system lines and speech", () => {
  it("keeps a person's sentence about invitations", () => {
    expect(classify("Alex invited me to dinner.", "가온")).toBe(Kind.Text);
    expect(classify("민수님이 나갔습니다", "가온")).toBe(Kind.Text);
    expect(classify("가온님이 나린님을 초대했습니다.", null)).toBe(Kind.SystemMember);
  });

  it("dates a deletion that opens an English export", () => {
    const text = [
      "The message has been deleted.",
      ...Array.from({ length: 12 }, (_, i) => `Aug 2, 2022 at 10:${10 + i} PM, Kim : hello ${i}`),
    ].join("\n");
    const { messages } = parseAuto(text);
    expect(Math.min(...messages.map((m) => m.ts))).toBeGreaterThan(new Date(2022, 0, 1).getTime());
  });
});

describe("numbers", () => {
  it("keeps silent weeks on the axis", () => {
    const { time } = report(
      roomOf([
        [at(1), "가온", "하나"],
        [at(100), "나린", "둘"],
      ]),
    );
    expect(time.weeks).toHaveLength(15);
    expect(time.weeks[1] - time.weeks[0]).toBe(7);
  });

  it("does not read a question into an address", () => {
    const lines: Line[] = Array.from({ length: 20 }, (_, i) => [at(1, i), "가온", `https://a.com/?q=${i}`]);
    const corpus = roomOf([...lines, [at(1, 30), "가온", "안녕"], [at(1, 31), "나린", "안녕"]]);
    expect(report(corpus).traits[0].questionRate).toBe(0);
  });

  it("counts only the people who spoke in the range", () => {
    const corpus = roomOf([
      [at(1), "가온", "하나"],
      [at(1, 1), "나린", "둘"],
      [at(50), "가온", "셋"],
    ]);
    const range = { from: at(40).getTime(), to: at(60).getTime() };
    expect(buildReport(corpus, { tokenizer: null, range }).overview.speakers).toBe(1);
  });

  it("gives a shared or uncontested first place to nobody", () => {
    const { traits } = report(
      roomOf([
        [at(1), "가온", "뭐해?"],
        [at(1, 1), "나린", "뭐해?"],
      ]),
    );
    const same = traits.map((t) => ({ ...t, messages: 100, questionRate: 0.9 }));
    const asks = (ts: SpeakerTraits[]) => awardTitles(ts, 200).filter((t) => t.label === "질문왕");
    expect(asks(same)).toEqual([]);
    expect(awardTitles([same[0], { ...same[1], messages: 1 }], 200)).toEqual([]);
  });

  it("does not count a late answer as none", () => {
    const moments = (gap: number) => {
      const corpus = roomOf([
        [at(1), "가온", "뭐해?"],
        [new Date(at(1).getTime() + gap * 60_000), "나린", "밥 먹어"],
        [at(3), "나린", "끝"],
      ]);
      const view = buildView(corpus, fullRange(corpus));
      return analyzeMoments(view, findSessions(view), 2).unanswered[0];
    };
    expect(moments(60)).toBe(0);
    expect(moments(600)).toBe(1);
  });

  it("asks for ten replies before ranking a pair", () => {
    const { network } = report(
      roomOf([
        [at(1), "가온", "하나"],
        [at(1, 1), "나린", "둘"],
      ]),
    );
    expect(pairFloor(network)).toBe(10);
  });
});

describe("balance", () => {
  it("counts equal talkers, and fewer when some lead", () => {
    expect(balanceOf([50, 50, 50, 50]).effective).toBeCloseTo(4);
    const led = balanceOf([500, 10, 10, 10]);
    expect(led.active).toBe(4);
    expect(led.effective).toBeLessThan(1.5);
    expect(balanceOf([3, 2]).effective).toBeNaN();
  });
});

describe("the fastest to reply", () => {
  it("may be somebody too quiet to have a colour", () => {
    const lines: Line[] = [];
    let ts = at(1).getTime();
    const say = (after: number, who: string) => lines.push([new Date((ts += after * 1000)), who, "말"]);
    // Eight people who take two minutes, and a ninth who takes five seconds.
    for (let i = 0; i < 400; i++) {
      say(120, `사람${i % 8}`);
      if (i % 16 === 0) say(5, "번개");
    }
    const r = report(roomOf(lines));
    expect(r.order.slice(0, 8).map((s) => r.speakers[s])).not.toContain("번개");
    expect(r.speakers[fastestReplier(r)!]).toBe("번개");
  });

  it("is nobody when nobody replied enough", () => {
    expect(
      fastestReplier(
        report(
          roomOf([
            [at(1), "가온", "하나"],
            [at(1, 1), "나린", "둘"],
          ]),
        ),
      ),
    ).toBeNull();
  });
});

describe("e-mail addresses", () => {
  it("are taken out, and a long run of letters costs no more than its length", () => {
    expect(normalizeForTokens("메일 a.b+c@d-e.com 로").replace(/\s+/g, " ").trim()).toBe("메일 로");
    expect(normalizeForTokens("abc@ def")).toBe("abc@ def");
    const started = performance.now();
    normalizeForTokens(`${"a".repeat(300_000)} @`);
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});

describe("chronicle", () => {
  it("reads who came and went", () => {
    expect(memberEvent("가온님이 나린님, 다솜님과 라온님을 초대했습니다.")).toEqual({
      action: "joined",
      names: ["나린", "다솜", "라온"],
    });
    expect(memberEvent("가온님이 나갔습니다.")).toEqual({ action: "left", names: ["가온"] });
    expect(memberEvent("가온님이 나린님을 내보냈습니다.")).toEqual({ action: "removed", names: ["나린"] });
    expect(memberEvent("Kim invited Lee and Park.")).toEqual({ action: "joined", names: ["Lee", "Park"] });
    expect(memberEvent("Kim left this chatroom.")).toEqual({ action: "left", names: ["Kim"] });
    expect(memberEvent("안녕하세요")).toBeNull();
  });

  it("lists the busy day, the end of a silence and only members who spoke", () => {
    const lines: Line[] = [[at(1), null, "가온님이 나린님과 유령님을 초대했습니다."]];
    for (let day = 1; day <= 30; day++) {
      const n = day === 20 ? 120 : 10;
      for (let i = 0; i < n; i++) lines.push([at(day, i), i % 2 === 0 ? "가온" : "나린", `말 ${day} ${i}`]);
    }
    lines.push([at(60), "나린", "오랜만"]);
    const { chronicle } = report(roomOf(lines));
    expect(chronicle.map((e) => e.kind)).toEqual(["first", "member", "busy", "resumed"]);
    expect(chronicle[1]).toMatchObject({ names: ["나린"] });
    expect(chronicle[2]).toMatchObject({ messages: 120, ratio: 12 });
    expect(chronicle[3]).toMatchObject({ days: 29 });
  });
});

describe("words together", () => {
  it("groups what comes up in the same talk", async () => {
    const lines: Line[] = [];
    const topics = [
      ["시험", "과제", "교수"],
      ["축구", "경기", "선수"],
      ["여행", "비행기", "호텔"],
      ["영화", "배우", "극장"],
      ["병원", "의사", "약국"],
      ["김치", "라면", "만두"],
    ];
    for (let day = 1; day <= 90; day++) {
      topics[day % 6].forEach((w, i) => lines.push([at(day, i), i % 2 === 0 ? "가온" : "나린", `${w} 이야기`]));
    }
    const tokenizer = await createTokenizer();
    const { clusters } = buildReport(roomOf(lines), { tokenizer });
    tokenizer.release();
    const groups = clusters.map((c) => [...c.words].sort().join());
    for (const t of topics) {
      const index = groups.indexOf([...t].sort().join());
      expect(index).toBeGreaterThanOrEqual(0);
      expect(clusters[index].together).toBe(15);
    }
  });
});

describe("borrowed words", () => {
  /** 가온 says `word` throughout; 나린 from `from` on. */
  const room = (word: string, from: number) => {
    const lines: Line[] = [];
    for (let day = 1; day <= 120; day++) {
      for (let i = 0; i < 6; i++) lines.push([at(day, i), i % 2 === 0 ? "가온" : "나린", `그날 ${day} ${i}`]);
      if (day % 2 === 0) lines.push([at(day, 10), "가온", `${word} 좋네`]);
      if (day >= from && day % 2 === 1) lines.push([at(day, 20), "나린", `${word} 맞네`]);
    }
    return roomOf(lines);
  };

  it("goes from the one who had it to the one who took it up", () => {
    const { influence } = report(room("킹받네", 70));
    expect(influence!.adoptions).toHaveLength(1);
    expect(influence!.adoptions[0]).toMatchObject({ word: "킹받네", from: 0, to: 1 });
  });

  it("says nothing when both had it from the start", () => {
    expect(report(room("킹받네", 1)).influence!.adoptions).toEqual([]);
  });

  it("does not hand out an everyday word", async () => {
    const tokenizer = await createTokenizer();
    const { influence } = buildReport(room("원래", 70), { tokenizer });
    tokenizer.release();
    expect(influence!.adoptions).toEqual([]);
  });
});
