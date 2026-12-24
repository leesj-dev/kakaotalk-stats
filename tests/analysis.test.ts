import { describe, expect, it } from "vitest";
import { buildCorpus, parseWithFormat, type Corpus } from "../src/parser";
import {
  analyzeNetwork,
  analyzeTime,
  analyzeReplies,
  buildReport,
  buildRoster,
  buildView,
  collectReplies,
  createRuleTokenizer,
  createTokenizer,
  formatDuration,
  formatReplyTime,
  fullRange,
  normalizeForTokens,
  REPLY_CAP_MS,
  replyAxis,
  DIST_BINS,
  spread,
  ruleStripJosa,
  weekdayOf,
  dayIndex,
  rollingMedian,
  quantileSorted,
} from "../src/analysis";
import { ANDROID } from "./fixtures";

/** Build a corpus from `HH:MM speaker: text` lines on a chosen day. */
function synth(lines: string[], startDay = "2024-03-04"): Corpus {
  const [y, m, d] = startDay.split("-").map(Number);
  const messages = lines.map((line) => {
    const [stamp, rest] = [line.slice(0, 5), line.slice(6)];
    const [hh, mm] = stamp.split(":").map(Number);
    const at = rest.indexOf(": ");
    const dayOffset = Number(rest.slice(0, 0)) || 0;
    return {
      ts: new Date(y, m - 1, d + dayOffset, hh, mm, 0).getTime(),
      speaker: rest.slice(0, at),
      text: rest.slice(at + 2),
    };
  });
  return buildCorpus(
    [{ format: "android", roomName: "t", savedAt: null, messages, skippedLines: 0 }],
    { roomId: "t", roomName: "t" },
  );
}

describe("date helpers", () => {
  it("puts 월요일 at index 0", () => {
    // v1 read weekday rows out of Object.values(), which is Sunday-first, then
    // labelled row 0 "월" — every row was showing the previous day.
    const monday = dayIndex(new Date(2024, 2, 4).getTime()); // 2024-03-04 is a Monday
    expect(weekdayOf(monday)).toBe(0);
    expect(weekdayOf(monday + 5)).toBe(5); // 토
    expect(weekdayOf(monday + 6)).toBe(6); // 일
  });
});

describe("reply speed", () => {
  it("measures the real gap, not minute-of-day", () => {
    const corpus = synth(["23:58 가온: 자러간다"]);
    const next = buildCorpus(
      [
        {
          format: "android",
          roomName: "t",
          savedAt: null,
          messages: [
            { ts: new Date(2024, 2, 4, 23, 58, 0).getTime(), speaker: "가온", text: "자러간다" },
            { ts: new Date(2024, 2, 5, 0, 3, 0).getTime(), speaker: "나린", text: "잘자" },
          ],
          skippedLines: 0,
        },
      ],
      { roomId: "t", roomName: "t" },
    );
    expect(corpus.n).toBe(1);

    const view = buildView(next, fullRange(next));
    const events = collectReplies(view);
    expect(events.n).toBe(1);
    // v1: 3 (min-of-day) − 1438 = −1435 → clamped to 0 but still counted.
    expect(events.gapMs[0]).toBe(5 * 60 * 1000);
  });

  it("does not count a message after a long silence as a reply", () => {
    const corpus = buildCorpus(
      [
        {
          format: "android",
          roomName: "t",
          savedAt: null,
          messages: [
            { ts: new Date(2024, 2, 4, 9, 0, 0).getTime(), speaker: "가온", text: "안녕" },
            { ts: new Date(2024, 2, 4, 18, 0, 0).getTime(), speaker: "나린", text: "이제 봤네" },
          ],
          skippedLines: 0,
        },
      ],
      { roomId: "t", roomName: "t" },
    );
    const events = collectReplies(buildView(corpus, fullRange(corpus)));
    // 9 hours later is not an answer. v1 recorded it as a 540-minute reply.
    expect(events.n).toBe(0);
    expect(REPLY_CAP_MS).toBe(3 * 60 * 60 * 1000);
  });

  it("reports a median, so one outlier cannot move it", () => {
    const base = new Date(2024, 2, 4, 9, 0, 0).getTime();
    const messages: Array<{ ts: number; speaker: string; text: string }> = [];
    let t = base;
    // 40 fast exchanges, then one very slow one.
    for (let i = 0; i < 40; i++) {
      messages.push({ ts: t, speaker: "가온", text: "왔어?" });
      t += 10_000;
      messages.push({ ts: t, speaker: "나린", text: "응" });
      t += 10_000;
    }
    messages.push({ ts: t, speaker: "가온", text: "자니" });
    t += 2.5 * 60 * 60 * 1000;
    messages.push({ ts: t, speaker: "나린", text: "안자" });

    const corpus = buildCorpus(
      [{ format: "android", roomName: "t", savedAt: null, messages, skippedLines: 0 }],
      { roomId: "t", roomName: "t" },
    );
    const view = buildView(corpus, fullRange(corpus));
    const events = collectReplies(view);
    const report = analyzeReplies(view, events, corpus.speakers.length);
    const narin = report.perSpeaker[corpus.speakers.indexOf("나린")];

    expect(narin.median).toBe(10_000);

    // The mean over the same events is minutes, not seconds — one 2.5-hour
    // outlier in 41 replies drags it up by more than 20×. v1 charted exactly
    // this mean, per day, which is why its reply-speed panel was a hairball.
    const gaps = [...events.gapMs].filter((_, i) => events.responder[i] === corpus.speakers.indexOf("나린"));
    const meanMs = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    expect(meanMs).toBeGreaterThan(narin.median * 20);
    expect(narin.within1min).toBeGreaterThan(0.9);
  });

  it("formats durations in Korean, never in milliseconds", () => {
    expect(formatDuration(45_000)).toBe("45초");
    expect(formatDuration(200_000)).toBe("3분 20초");
    expect(formatDuration(3_900_000)).toBe("1시간 5분");
    expect(formatDuration(Number.NaN)).toBe("—");
  });
});

describe("time", () => {
  it("normalises weekday counts by how often each weekday occurs", () => {
    const messages: Array<{ ts: number; speaker: string; text: string }> = [];
    // The range 2024-03-04 … 2024-03-18 holds three Mondays but only two
    // Tuesdays. 3 messages per Monday (9) beats 4 per Tuesday (8) on raw
    // totals, while the per-day average says the opposite — which is the point.
    for (const offset of [0, 7, 14]) {
      for (let i = 0; i < 3; i++) {
        messages.push({
          ts: new Date(2024, 2, 4 + offset, 12, i).getTime(),
          speaker: "가온",
          text: "월",
        });
      }
    }
    for (const offset of [0, 7]) {
      for (let i = 0; i < 4; i++) {
        messages.push({
          ts: new Date(2024, 2, 5 + offset, 12, i).getTime(),
          speaker: "가온",
          text: "화",
        });
      }
    }

    const corpus = buildCorpus(
      [{ format: "android", roomName: "t", savedAt: null, messages, skippedLines: 0 }],
      { roomId: "t", roomName: "t" },
    );
    const time = analyzeTime(buildView(corpus, fullRange(corpus)), 1);

    expect(time.byWeekday[0]).toBe(9); // 월 total
    expect(time.byWeekday[1]).toBe(8); // 화 total
    expect(time.weekdayOccurrences[0]).toBe(3);
    expect(time.weekdayOccurrences[1]).toBe(2);
    // Raw totals would say 월; per-occurrence averages (3 vs 4) say 화.
    expect(time.busiestWeekday).toBe(1);
  });

  it("finds the longest silence and the longest streak", () => {
    const messages: Array<{ ts: number; speaker: string; text: string }> = [];
    for (const day of [0, 1, 2, 10]) {
      messages.push({ ts: new Date(2024, 2, 4 + day, 12).getTime(), speaker: "가온", text: "x" });
    }
    const corpus = buildCorpus(
      [{ format: "android", roomName: "t", savedAt: null, messages, skippedLines: 0 }],
      { roomId: "t", roomName: "t" },
    );
    const time = analyzeTime(buildView(corpus, fullRange(corpus)), 1);

    expect(time.activeDays).toBe(4);
    expect(time.spanDays).toBe(11);
    expect(time.longestStreak?.days).toBe(3);
    expect(time.longestSilence?.days).toBe(7);
  });
});

describe("relationship network", () => {
  it("normalises away the loudest-person artefact", () => {
    // 가온 talks to everyone; 나린 and 다솜 answer each other far more often
    // than their volumes alone would predict.
    const messages: Array<{ ts: number; speaker: string; text: string }> = [];
    let t = new Date(2024, 2, 4, 9, 0, 0).getTime();
    const say = (who: string) => {
      messages.push({ ts: t, speaker: who, text: "x" });
      t += 30_000;
    };
    for (let i = 0; i < 60; i++) {
      say("가온");
      say(i % 2 === 0 ? "나린" : "다솜");
    }
    for (let i = 0; i < 40; i++) {
      say("나린");
      say("다솜");
    }

    const corpus = buildCorpus(
      [{ format: "android", roomName: "t", savedAt: null, messages, skippedLines: 0 }],
      { roomId: "t", roomName: "t" },
    );
    const view = buildView(corpus, fullRange(corpus));
    const net = analyzeNetwork(collectReplies(view), corpus.speakers.length);

    const pair = (a: string, b: string) => {
      const ia = corpus.speakers.indexOf(a);
      const ib = corpus.speakers.indexOf(b);
      return net.pairs.find(
        (p) => (p.a === ia && p.b === ib) || (p.a === ib && p.b === ia),
      )!;
    };

    const narinDasom = pair("나린", "다솜");
    const gaonNarin = pair("가온", "나린");

    expect(narinDasom.mutual).toBeGreaterThan(0);
    // Raw counts would put 가온 on top of every pair; observed/expected does not.
    expect(narinDasom.oe).toBeGreaterThan(gaonNarin.oe);
    expect(net.pairs[0]).toBe(narinDasom);
  });

  it("reads 1 for a pair with nobody else to answer", () => {
    const corpus = synth(["09:00 가온: 안녕", "09:01 나린: 안녕", "09:02 가온: 밥", "09:03 나린: 응"]);
    const { pairs } = analyzeNetwork(collectReplies(buildView(corpus, fullRange(corpus))), 2);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].oe).toBeCloseTo(1);
  });

  it("does not put every pair above chance in a room of three taking turns", () => {
    const order = ["가온", "나린", "다솜", "가온", "다솜", "나린"];
    const corpus = synth(Array.from({ length: 48 }, (_, i) => `09:${String(i).padStart(2, "0")} ${order[i % 6]}: 말`));
    const { pairs } = analyzeNetwork(collectReplies(buildView(corpus, fullRange(corpus))), 3);
    expect(pairs).toHaveLength(3);
    for (const p of pairs) expect(Math.abs(p.oe - 1)).toBeLessThan(0.15);
  });
});

describe("tokenizer", () => {
  it("strips KakaoTalk's own anonymiser tokens", () => {
    // v1 counted "#@이름#가" as a keyword.
    expect(normalizeForTokens("#@이름#가 왔어").trim()).toBe("가 왔어");
    expect(normalizeForTokens("ㅋㅋㅋ 진짜").trim()).toBe("진짜");
    expect(normalizeForTokens("https://a.b/c 봐봐").trim()).toBe("봐봐");
  });

  it("rule fallback strips particles without eating the stem", () => {
    expect(ruleStripJosa("학교에서")).toBe("학교");
    expect(ruleStripJosa("학교가")).toBe("학교");
    expect(ruleStripJosa("학교는")).toBe("학교");
    // The stem has to survive: 고양이 must not become 고양.
    expect(ruleStripJosa("고양이")).toBe("고양이");
  });

  it("rule fallback still collapses inflections to one key", () => {
    const tok = createRuleTokenizer();
    const key = (s: string) => tok.nouns(s).join("|");
    expect(key("학교에서")).toBe("학교");
    expect(key("학교가")).toBe("학교");
    expect(key("학교는")).toBe("학교");
  });

  it("morphological analyser collapses inflections and keeps real nouns", async () => {
    const tok = await createTokenizer();
    tok.learn(["가온", "나린"]);
    expect(tok.mode).toBe("morph");

    const of = (s: string) => [...tok.nouns(s)];
    // The whole point of the rewrite.
    expect(of("학교에서 만나")).toContain("학교");
    expect(of("학교가 좋아")).toContain("학교");
    expect(of("학교는 멀어")).toContain("학교");
    // …without the naive stripper's damage.
    expect(of("고양이가 귀여워")).toContain("고양이");
    expect(of("고양이가 귀여워")).not.toContain("고양");
    // Stopwords and one-syllable noise are gone.
    expect(of("그냥 진짜 너무 좋다")).toEqual([]);
    tok.release();
  });
});

describe("minute-resolution exports", () => {
  /** A txt export: timestamps truncated to the minute, so most gaps are 0. */
  function chattyMinuteLog() {
    const messages: Array<{ ts: number; speaker: string; text: string }> = [];
    const base = new Date(2024, 2, 4, 9, 0, 0).getTime();
    for (let i = 0; i < 200; i++) {
      const minute = base + i * 10 * 60_000;
      // 가온 and 나린 volley inside a single minute, so every one of these gaps
      // is recorded as exactly 0. 다솜 always answers four minutes later.
      for (let k = 0; k < 6; k++) {
        messages.push({ ts: minute, speaker: k % 2 === 0 ? "가온" : "나린", text: "응" });
      }
      messages.push({ ts: minute + 4 * 60_000, speaker: "다솜", text: "미안 이제 봄" });
    }
    return buildCorpus(
      [{ format: "android", roomName: "t", savedAt: null, messages, skippedLines: 0 }],
      { roomId: "t", roomName: "t" },
    );
  }

  it("reports the source resolution and refuses to call a 0 gap '0초'", () => {
    const corpus = chattyMinuteLog();
    const view = buildView(corpus, fullRange(corpus));
    const report = analyzeReplies(view, collectReplies(view), corpus.speakers.length);

    expect(report.resolutionMs).toBe(60_000);
    expect(report.overallMedian).toBe(0);
    // v1 would have printed "0초", which is a claim the file cannot support.
    expect(formatReplyTime(0, report.resolutionMs)).toBe("1분 미만");
    expect(report.medianResolvable).toBe(false);
  });

  it("still separates people when every median collapses to zero", () => {
    const corpus = chattyMinuteLog();
    const view = buildView(corpus, fullRange(corpus));
    const report = analyzeReplies(view, collectReplies(view), corpus.speakers.length);

    const of = (name: string) => report.perSpeaker[corpus.speakers.indexOf(name)];
    // All three medians are 0 — the chart that ranks on medians shows three
    // identical rows, which is exactly the bug being fixed here.
    expect(of("나린").median).toBe(0);
    expect(of("다솜").median).toBeGreaterThan(0);

    // The bucket shares do distinguish them.
    expect(of("나린").buckets[0]).toBeCloseTo(1, 5);
    expect(of("다솜").buckets[0]).toBeCloseTo(0, 5);
    expect(of("나린").within1min).toBeGreaterThan(of("다솜").within1min);
  });

  it("places a zero gap on the axis instead of clamping it to the floor", () => {
    const axis = replyAxis(60_000, REPLY_CAP_MS);
    // A plain log axis cannot express 0 at all; this one puts it at the origin
    // and still separates it from a one-minute gap.
    expect(axis.to(0)).toBe(0);
    expect(axis.to(60_000)).toBeGreaterThan(0);
    expect(axis.to(60_000)).toBeLessThan(axis.to(600_000));
    expect(axis.to(REPLY_CAP_MS)).toBeCloseTo(1, 5);

    const none = new Float64Array(DIST_BINS);
    spread(none, 0, 60_000, 1);
    expect(none[0]).toBeGreaterThan(0);
    const ten = new Float64Array(DIST_BINS);
    spread(ten, 600_000, 60_000, 1);
    expect(ten[0]).toBe(0);
  });
});

describe("excluding speakers", () => {
  function withBot() {
    const messages: Array<{ ts: number; speaker: string; text: string }> = [];
    const base = new Date(2024, 2, 4, 9, 0, 0).getTime();
    for (let i = 0; i < 60; i++) {
      messages.push({ ts: base + i * 120_000, speaker: "가온", text: "안녕 친구" });
      messages.push({ ts: base + i * 120_000 + 30_000, speaker: "뉴스봇", text: "속보 뉴스 전달" });
    }
    return buildCorpus(
      [{ format: "csv", roomName: "t", savedAt: null, messages, skippedLines: 0 }],
      { roomId: "t", roomName: "t" },
    );
  }

  it("keeps an excluded speaker out of every count", () => {
    const corpus = withBot();
    const bot = corpus.speakers.indexOf("뉴스봇");

    const withAll = buildReport(corpus);
    const without = buildReport(corpus, { roster: buildRoster(corpus, [bot]) });

    expect(withAll.overview.messages).toBe(120);
    expect(without.overview.messages).toBe(60);
    expect(without.order).not.toContain(bot);
    expect(without.excluded).toEqual([bot]);
    // The bot was half of every reply pair; dropping it drops them all.
    expect(without.replies.events).toBe(0);
    expect(without.titles.every((t) => t.speaker !== bot)).toBe(true);
  });
});

describe("emoji", () => {
  it("counts an emoji once whether or not it carries the presentation selector", async () => {
    const base = new Date(2024, 2, 4, 9, 0, 0).getTime();
    const messages = [
      // U+2705 alone, then the same emoji followed by VS16. KakaoTalk emits both.
      { ts: base, speaker: "가온", text: "✅ 확인" },
      { ts: base + 60_000, speaker: "나린", text: "✅️ 확인" },
      { ts: base + 120_000, speaker: "가온", text: "✅️ 또 확인" },
    ];
    const corpus = buildCorpus(
      [{ format: "csv", roomName: "t", savedAt: null, messages, skippedLines: 0 }],
      { roomId: "t", roomName: "t" },
    );

    const tokenizer = createRuleTokenizer();
    const report = buildReport(corpus, { tokenizer });
    const check = report.words!.emojiTop.filter((e) => e.word.includes("✅"));

    // Previously this listed ✅ twice, with the counts split between them.
    expect(check).toHaveLength(1);
    expect(check[0].count).toBe(3);
  });
});

describe("stats", () => {
  it("interpolates quantiles", () => {
    expect(quantileSorted([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantileSorted([1, 2, 3], 0.5)).toBe(2);
    expect(quantileSorted([], 0.5)).toBeNaN();
  });

  it("smooths with a centred rolling median", () => {
    const noisy = [1, 100, 1, 1, 100, 1, 1];
    const smoothed = rollingMedian(noisy, 1);
    expect(smoothed.every((v) => v <= 100)).toBe(true);
    expect(smoothed[3]).toBe(1);
  });
});

describe("full report", () => {
  const corpus = buildCorpus([parseWithFormat(ANDROID, "android")], {
    roomId: "r",
    roomName: "테스트방",
  });

  it("assigns colour slots once, by overall volume", () => {
    const roster = buildRoster(corpus);
    // The dataviz rule: colour follows the entity, so a filtered view must not
    // renumber the survivors.
    const wide = buildReport(corpus, { roster });
    const narrow = buildReport(corpus, {
      roster,
      range: { from: corpus.ts[0], to: corpus.ts[Math.floor(corpus.n / 2)] },
    });
    expect(narrow.slot).toEqual(wide.slot);
  });

  it("excludes system lines from the message count", () => {
    const report = buildReport(corpus);
    expect(report.overview.messages).toBe(corpus.n - report.media.system);
    expect(report.media.system).toBeGreaterThan(0);
  });

  it("counts media placeholders as media, not as words", () => {
    const report = buildReport(corpus);
    // 사진 + 사진 3장, but not "사진 어때여".
    expect(report.media.total.photo).toBe(2);
  });

  it("awards each title to at most one person", () => {
    const report = buildReport(corpus);
    const ids = report.titles.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of report.titles) {
      expect(report.speakers[t.speaker]).toBeTruthy();
    }
  });
});

describe("titles measure what they say", () => {
  function report(lines: Array<[string, string]>) {
    const base = new Date(2024, 2, 4, 9, 0, 0).getTime();
    const messages = lines.map(([speaker, text], i) => ({ ts: base + i * 60_000, speaker, text }));
    return buildReport(
      buildCorpus([{ format: "csv", roomName: "t", savedAt: null, messages, skippedLines: 0 }], {
        roomId: "t",
        roomName: "t",
      }),
      { tokenizer: createRuleTokenizer() },
    );
  }
  const trait = (r: ReturnType<typeof report>, name: string) => r.traits[r.speakers.indexOf(name)];

  it("does not count crying as laughing, or laughing as abbreviating", () => {
    const r = report([
      ["가온", "ㅠㅠㅠ"], ["나린", "ㅋㅋㅋ"], ["다솜", "ㅇㅋ"],
    ]);
    expect(trait(r, "가온").laughRate).toBe(0);
    expect(trait(r, "나린").laughRate).toBe(1);
    expect(["가온", "나린", "다솜"].map((n) => trait(r, n).chosungRate)).toEqual([0, 0, 1]);
  });

  it("does not hand 어휘부자 to whoever said least", () => {
    const vocabulary = Array.from({ length: 400 }, (_, i) => `낱말${String.fromCharCode(0xac00 + i * 7)}`);
    const lines: Array<[string, string]> = [];
    // 가온 uses 400 words over and over; 나린 has 30 and stops at 600 tokens.
    for (let i = 0; i < 4000; i++) lines.push(["가온", vocabulary[i % 400]]);
    for (let i = 0; i < 600; i++) lines.push(["나린", vocabulary[i % 30]]);
    for (let i = 0; i < 60; i++) lines.push(["다솜", vocabulary[i]]);
    const r = report(lines);
    expect(trait(r, "가온").vocabularyRichness).toBeGreaterThan(trait(r, "나린").vocabularyRichness * 3);
    expect(trait(r, "다솜").vocabularyRichness).toBeNaN();
  });
});
