import { Kind, isMedia, messageText } from "../parser";
import type { ReplyReport } from "./reply";
import type { SessionRoles } from "./sessions";
import type { View } from "./view";

/**
 * How each person writes, as opposed to how much.
 *
 * Everything here is a rate rather than a count, so a quiet participant can
 * still be the one who asks all the questions.
 */
export interface SpeakerTraits {
  speaker: number;
  messages: number;
  share: number;
  /** mean characters per text message */
  meanLength: number;
  questionRate: number;
  exclamationRate: number;
  /** messages of three characters or fewer */
  shortRate: number;
  /** mean length of an uninterrupted run of their own messages */
  burstIndex: number;
  emoticonRate: number;
  photoRate: number;
  linkRate: number;
  deletedCount: number;
  /** sentence endings in 요 / 습니다 */
  politeRate: number;
  /** messages that are nothing but jamo — ㅇㅇ, ㄱㅅ, ㅇㅋ */
  chosungRate: number;
  /** 00–05시 */
  nightRate: number;
  /** 06–09시 */
  morningRate: number;
  /** share of conversations this person opened */
  openerRate: number;
  /** share of conversations this person had the last word in */
  closerRate: number;
  /** ms; NaN when they have too few replies to say */
  replyMedian: number;
  /** share of their replies sent inside a minute */
  replyWithin1min: number;
  laughRate: number;
  /** distinct nouns ÷ noun tokens */
  vocabularyRichness: number;
}

const QUESTION = /[?？]/;
const EXCLAMATION = /[!！]/;
const POLITE_END = /(?:요|죠|쇼|습니다|ㅂ니다|십시오|옵니다)[.!?~♡♥ㅋㅎ\s]*$/;
const ALL_JAMO = /^[ㄱ-ㆎ\s.,!?~ㅡ]+$/;

export function analyzeStyle(
  view: View,
  speakerCount: number,
  roles: SessionRoles,
  replies: ReplyReport,
  laughRate: number[],
  vocabulary: { distinct: Uint32Array; tokens: Uint32Array },
): SpeakerTraits[] {
  const { idx, corpus } = view;

  const messages = new Uint32Array(speakerCount);
  const textMessages = new Uint32Array(speakerCount);
  const charTotal = new Float64Array(speakerCount);
  const questions = new Uint32Array(speakerCount);
  const exclamations = new Uint32Array(speakerCount);
  const shorts = new Uint32Array(speakerCount);
  const polite = new Uint32Array(speakerCount);
  const chosung = new Uint32Array(speakerCount);
  const emoticons = new Uint32Array(speakerCount);
  const photos = new Uint32Array(speakerCount);
  const links = new Uint32Array(speakerCount);
  const deleted = new Uint32Array(speakerCount);
  const night = new Uint32Array(speakerCount);
  const morning = new Uint32Array(speakerCount);
  const bursts = new Uint32Array(speakerCount);

  let prevSpeaker = -1;
  for (let k = 0; k < idx.length; k++) {
    const i = idx[k];
    const s = corpus.speaker[i];
    const kind = corpus.kind[i];
    messages[s]++;

    // A burst is one uninterrupted run; counting runs lets us divide messages
    // by runs to get "도배 지수" without another pass.
    if (s !== prevSpeaker) {
      bursts[s]++;
      prevSpeaker = s;
    }

    const hour = new Date(corpus.ts[i]).getHours();
    if (hour < 6) night[s]++;
    else if (hour < 10) morning[s]++;

    if (kind === Kind.Emoticon) emoticons[s]++;
    else if (kind === Kind.Photo || kind === Kind.Video) photos[s]++;
    else if (kind === Kind.Link) links[s]++;
    else if (kind === Kind.Deleted) deleted[s]++;

    if (isMedia(kind)) continue;

    const text = messageText(corpus, i);
    textMessages[s]++;
    charTotal[s] += text.length;
    if (QUESTION.test(text)) questions[s]++;
    if (EXCLAMATION.test(text)) exclamations[s]++;
    if (text.trim().length <= 3) shorts[s]++;
    if (POLITE_END.test(text.trim())) polite[s]++;
    if (ALL_JAMO.test(text) && text.trim().length > 0) chosung[s]++;
  }

  const totalMessages = idx.length;
  const out: SpeakerTraits[] = [];

  for (let s = 0; s < speakerCount; s++) {
    const m = messages[s];
    const t = textMessages[s];
    const rate = (n: number, denom: number) => (denom === 0 ? 0 : n / denom);

    out.push({
      speaker: s,
      messages: m,
      share: rate(m, totalMessages),
      meanLength: rate(charTotal[s], t),
      questionRate: rate(questions[s], t),
      exclamationRate: rate(exclamations[s], t),
      shortRate: rate(shorts[s], t),
      burstIndex: bursts[s] === 0 ? 0 : m / bursts[s],
      emoticonRate: rate(emoticons[s], m),
      photoRate: rate(photos[s], m),
      linkRate: rate(links[s], m),
      deletedCount: deleted[s],
      politeRate: rate(polite[s], t),
      chosungRate: rate(chosung[s], t),
      nightRate: rate(night[s], m),
      morningRate: rate(morning[s], m),
      openerRate: rate(roles.opener[s], roles.sessions),
      closerRate: rate(roles.closer[s], roles.sessions),
      replyMedian: replies.perSpeaker[s]?.median ?? Number.NaN,
      replyWithin1min: replies.perSpeaker[s]?.within1min ?? Number.NaN,
      laughRate: laughRate[s] ?? 0,
      vocabularyRichness:
        vocabulary.tokens[s] === 0 ? 0 : vocabulary.distinct[s] / vocabulary.tokens[s],
    });
  }

  return out;
}

// ---------------------------------------------------------------------------
// Titles
// ---------------------------------------------------------------------------

export interface TitleDef {
  id: string;
  label: string;
  /** What the title is measuring, shown under the chip. */
  caption: string;
  metric: (t: SpeakerTraits) => number;
  /** Rendered value for the winner. */
  format: (t: SpeakerTraits) => string;
  /** Lower value wins (reply speed, say). */
  lowerWins?: boolean;
}

const pct = (v: number) => `${(v * 100).toFixed(0)}%`;

export const TITLES: readonly TitleDef[] = [
  {
    id: "talker",
    label: "수다왕",
    caption: "가장 많이 말한 사람",
    metric: (t) => t.messages,
    format: (t) => `${t.messages.toLocaleString("ko-KR")}건`,
  },
  {
    id: "questioner",
    label: "질문왕",
    caption: "물음표를 가장 자주 쓴 사람",
    metric: (t) => t.questionRate,
    format: (t) => pct(t.questionRate),
  },
  {
    id: "curt",
    label: "단답왕",
    caption: "세 글자 이하 메시지 비율",
    metric: (t) => t.shortRate,
    format: (t) => pct(t.shortRate),
  },
  {
    id: "spammer",
    label: "도배왕",
    caption: "한 번 말할 때 연속으로 보내는 개수",
    metric: (t) => t.burstIndex,
    format: (t) => `연속 ${t.burstIndex.toFixed(1)}개`,
  },
  {
    id: "novelist",
    label: "장문가",
    caption: "메시지 하나가 가장 긴 사람",
    metric: (t) => t.meanLength,
    format: (t) => `평균 ${t.meanLength.toFixed(0)}자`,
  },
  {
    id: "owl",
    label: "올빼미",
    caption: "새벽 0–6시 대화 비율",
    metric: (t) => t.nightRate,
    format: (t) => pct(t.nightRate),
  },
  {
    id: "lark",
    label: "얼리버드",
    caption: "아침 6–10시 대화 비율",
    metric: (t) => t.morningRate,
    format: (t) => pct(t.morningRate),
  },
  {
    id: "quick",
    label: "답장요정",
    caption: "1분 안에 답한 비율",
    // Ranked on the within-a-minute share rather than the median: txt exports
    // only carry minute resolution, so medians there tie at zero and the title
    // would go to whoever happens to be first in the list.
    metric: (t) => t.replyWithin1min,
    format: (t) => pct(t.replyWithin1min),
  },
  {
    id: "starter",
    label: "대화시동인",
    caption: "대화를 가장 자주 먼저 연 사람",
    metric: (t) => t.openerRate,
    format: (t) => pct(t.openerRate),
  },
  {
    id: "closer",
    label: "마무리요정",
    caption: "마지막 말을 가장 자주 한 사람",
    metric: (t) => t.closerRate,
    format: (t) => pct(t.closerRate),
  },
  {
    id: "emoticon",
    label: "이모티콘 장인",
    caption: "이모티콘 사용 비율",
    metric: (t) => t.emoticonRate,
    format: (t) => pct(t.emoticonRate),
  },
  {
    id: "photographer",
    label: "사진사",
    caption: "사진·동영상 공유 비율",
    metric: (t) => t.photoRate,
    format: (t) => pct(t.photoRate),
  },
  {
    id: "curator",
    label: "링크수집가",
    caption: "링크 공유 비율",
    metric: (t) => t.linkRate,
    format: (t) => pct(t.linkRate),
  },
  {
    id: "polite",
    label: "존댓말러",
    caption: "존댓말 종결 비율",
    metric: (t) => t.politeRate,
    format: (t) => pct(t.politeRate),
  },
  {
    id: "chosung",
    label: "초성러",
    caption: "자음만으로 보낸 메시지 비율",
    metric: (t) => t.chosungRate,
    format: (t) => pct(t.chosungRate),
  },
  {
    id: "laugh",
    label: "웃음부자",
    caption: "ㅋ·ㅎ가 들어간 메시지 비율",
    metric: (t) => t.laughRate,
    format: (t) => pct(t.laughRate),
  },
  {
    id: "lexicon",
    label: "어휘부자",
    caption: "쓰는 단어의 다양함",
    metric: (t) => t.vocabularyRichness,
    format: (t) => `${(t.vocabularyRichness * 100).toFixed(1)}%`,
  },
];

export interface AwardedTitle {
  id: string;
  label: string;
  caption: string;
  speaker: number;
  value: string;
}

/**
 * Each title goes to whoever tops its metric. A floor on message count keeps a
 * three-message lurker from becoming 질문왕 on the strength of one "?".
 */
export function awardTitles(traits: SpeakerTraits[], totalMessages: number): AwardedTitle[] {
  const floor = Math.max(20, Math.floor(totalMessages * 0.01));
  const eligible = traits.filter((t) => t.messages >= floor);
  const pool = eligible.length > 0 ? eligible : traits;

  const out: AwardedTitle[] = [];
  for (const def of TITLES) {
    let best: SpeakerTraits | null = null;
    let bestValue = def.lowerWins ? Infinity : -Infinity;

    for (const t of pool) {
      const v = def.metric(t);
      if (!Number.isFinite(v)) continue;
      if (def.lowerWins ? v < bestValue : v > bestValue) {
        bestValue = v;
        best = t;
      }
    }

    if (best === null || bestValue === 0) continue;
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
