import { formatCount, formatPercent } from "../format";
import { crazesOf, type BuzzReport } from "./buzz";
import { EXPRESSIONS, type ExpressionId, type ExpressionReport } from "./expressions";
import type { MomentReport } from "./moments";
import { tally } from "./stats";
import type { SpeakerTraits } from "./traits";

export interface AwardedTitle {
  id: string;
  label: string;
  caption: string;
  speaker: number;
  value: string;
}

interface TitleDef {
  id: string;
  label: string;
  /** What the title is measuring, shown under the chip. */
  caption: string;
  metric: (t: SpeakerTraits) => number;
  /** Rendered value for the winner. */
  format: (t: SpeakerTraits) => string;
}

const TITLES: readonly TitleDef[] = [
  {
    id: "talker",
    label: "수다왕",
    caption: "메시지",
    metric: (t) => t.messages,
    format: (t) => `${formatCount(t.messages)}개`,
  },
  {
    id: "questioner",
    label: "질문왕",
    caption: "물음표",
    metric: (t) => t.questionRate,
    format: (t) => formatPercent(t.questionRate),
  },
  {
    id: "curt",
    label: "단답왕",
    caption: "세 글자 이하",
    metric: (t) => t.shortRate,
    format: (t) => formatPercent(t.shortRate),
  },
  {
    id: "spammer",
    label: "도배왕",
    caption: "연속 메시지",
    metric: (t) => t.burstIndex,
    format: (t) => `${t.burstIndex.toFixed(1)}개`,
  },
  {
    id: "novelist",
    label: "장문가",
    caption: "메시지당 평균",
    metric: (t) => t.meanLength,
    format: (t) => `${t.meanLength.toFixed(0)}자`,
  },
  {
    id: "owl",
    label: "올빼미",
    caption: "0시부터 6시까지",
    metric: (t) => t.nightRate,
    format: (t) => formatPercent(t.nightRate),
  },
  {
    id: "lark",
    label: "얼리버드",
    caption: "6시부터 12시까지",
    metric: (t) => t.morningRate,
    format: (t) => formatPercent(t.morningRate),
  },
  {
    id: "quick",
    label: "답장요정",
    caption: "1분 안에 답장",
    // Ranked on the within-a-minute share rather than the median: txt exports
    // only carry minute resolution, so medians there tie at zero and the title
    // would go to whoever happens to be first in the list.
    metric: (t) => t.replyWithin1min,
    format: (t) => formatPercent(t.replyWithin1min),
  },
  {
    id: "starter",
    label: "대화시동인",
    caption: "먼저 시작한 대화",
    metric: (t) => t.openerRate,
    format: (t) => formatPercent(t.openerRate),
  },
  {
    id: "closer",
    label: "마무리요정",
    caption: "마지막으로 말한 대화",
    metric: (t) => t.closerRate,
    format: (t) => formatPercent(t.closerRate),
  },
  {
    id: "emoticon",
    label: "이모티콘 장인",
    caption: "이모티콘",
    metric: (t) => t.emoticonRate,
    format: (t) => formatPercent(t.emoticonRate),
  },
  {
    id: "photographer",
    label: "사진사",
    caption: "사진, 동영상",
    metric: (t) => t.photoRate,
    format: (t) => formatPercent(t.photoRate),
  },
  {
    id: "curator",
    label: "링크수집가",
    caption: "링크",
    metric: (t) => t.linkRate,
    format: (t) => formatPercent(t.linkRate),
  },
  {
    id: "polite",
    label: "존댓말러",
    caption: "존댓말",
    metric: (t) => t.politeRate,
    format: (t) => formatPercent(t.politeRate),
  },
  {
    id: "chosung",
    label: "초성러",
    caption: "초성만 쓴 메시지",
    metric: (t) => t.chosungRate,
    format: (t) => formatPercent(t.chosungRate),
  },
  {
    id: "laugh",
    label: "웃음부자",
    caption: "ㅋ, ㅎ",
    metric: (t) => t.laughRate,
    format: (t) => formatPercent(t.laughRate),
  },
  {
    id: "lexicon",
    label: "어휘부자",
    caption: "단어 500개당",
    metric: (t) => t.vocabularyRichness,
    format: (t) => `${t.vocabularyRichness.toFixed(0)}종`,
  },
];

/** Fewer messages than this and a person is not in the running for a title. */
export function titleFloor(totalMessages: number): number {
  return Math.max(20, Math.floor(totalMessages * 0.01));
}

const contenders = (traits: SpeakerTraits[], totalMessages: number) =>
  traits.filter((t) => t.messages >= titleFloor(totalMessages));

/**
 * Each title goes to whoever tops its metric. A floor on message count keeps a
 * three-message lurker from becoming 질문왕 on the strength of one "?". A shared
 * first place goes to nobody.
 */
export function awardTitles(traits: SpeakerTraits[], totalMessages: number): AwardedTitle[] {
  const pool = contenders(traits, totalMessages);
  // First of one is no contest.
  if (pool.length < 2) return [];

  const out: AwardedTitle[] = [];
  for (const def of TITLES) {
    let best: SpeakerTraits | null = null;
    let tied = false;
    let bestValue = -Infinity;

    for (const t of pool) {
      const v = def.metric(t);
      if (!Number.isFinite(v)) continue;
      if (v > bestValue) {
        bestValue = v;
        best = t;
        tied = false;
      } else if (v === bestValue) tied = true;
    }

    if (best === null || tied || bestValue === 0) continue;
    out.push({
      id: def.id,
      label: def.label,
      caption: def.caption,
      speaker: best.speaker,
      value: def.format(best),
    });
  }
  return out;
}

/** Whoever was first with the most of the room's new words, when that is one person. */
export function trendsetterTitle(buzz: BuzzReport | null): AwardedTitle[] {
  const firsts = new Map<number, number>();
  for (const { people } of buzz === null ? [] : crazesOf(buzz)) {
    tally(firsts, people[0].speaker);
  }
  const [best, next] = [...firsts].sort((a, b) => b[1] - a[1]);
  if (best === undefined || best[1] < 2 || best[1] === next?.[1]) return [];
  return [
    {
      id: "trendsetter",
      label: "유행 선도자",
      caption: "처음 쓴 유행어",
      speaker: best[0],
      value: `${best[1]}개`,
    },
  ];
}

/**
 * Titles for what people did day by day. Each needs a clear winner: a shared
 * first place, or a first place earned by doing something twice, is no title.
 */
export function habitTitles(
  traits: SpeakerTraits[],
  activeDays: number,
  moments: MomentReport,
  expressions: ExpressionReport,
): AwardedTitle[] {
  const pool = contenders(
    traits,
    traits.reduce((n, t) => n + t.messages, 0),
  ).map((t) => t.speaker);
  if (pool.length < 2) return [];

  const out: AwardedTitle[] = [];
  const award = (
    id: string,
    label: string,
    caption: string,
    score: (s: number) => number,
    format: (v: number) => string,
    least: number,
  ) => {
    const [best, next] = [...pool].sort((a, b) => score(b) - score(a));
    if (score(best) < least || score(best) === score(next)) return;
    out.push({ id, label, caption, speaker: best, value: format(score(best)) });
  };
  const times = (v: number) => `${formatCount(v)}번`;
  const days = (v: number) => `${formatCount(v)}일`;
  const S = traits.length;
  /** How often, not how many times, or the most talkative person takes them all. */
  const express = (id: ExpressionId, label: string) => {
    const e = EXPRESSIONS.findIndex((x) => x.id === id);
    const uses = (s: number) => expressions.counts[e * S + s];
    const rate = (s: number) => (uses(s) < 5 ? 0 : uses(s) / expressions.texts[s]);
    award(id, label, `${EXPRESSIONS[e].label} 표현`, rate, (v) => formatPercent(v, 1), Number.EPSILON);
  };

  if (activeDays >= 7) {
    award("regular", "개근상", "대화한 날", (s) => moments.attendance[s].days, days, 5);
    award("headliner", "하루의 주인공", "가장 많이 말한 날", (s) => moments.dayTops[s], days, 3);
    award("greeter", "아침 당번", "하루를 처음 연 날", (s) => moments.dayFirsts[s], days, 3);
    award("nightwatch", "새벽지기", "2시 넘어서도 말한 날", (s) => moments.lateNights[s], days, 3);
  }
  award("icebreaker", "침묵 해결사", "하루 넘는 침묵을 깬 횟수", (s) => moments.icebreaks[s], times, 3);
  award("echo", "따라쟁이", "앞사람 말을 따라 한 횟수", (s) => moments.echoes.joined[s], times, 3);
  express("thanks", "감사왕");
  express("sorry", "사과왕");
  express("praise", "칭찬왕");
  express("surprise", "리액션 부자");
  express("tears", "눈물왕");
  express("love", "애정 표현가");
  award("caller", "전화왕", "먼저 건 통화", (s) => moments.calls.placed[s], times, 3);
  return out;
}
