import { Kind, isMedia, messageText, withoutLinks } from "../parser";
import type { ReplyReport } from "./reply";
import { SESSION_GAP_MS, type SessionRoles } from "./sessions";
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
  /** sentence endings in 요 / 습니다 */
  politeRate: number;
  /** messages that are nothing but consonants — ㅇㅇ, ㄱㅅ, ㅇㅋ — laughter aside */
  chosungRate: number;
  /** 00–05시 */
  nightRate: number;
  /** 06–11시 */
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
  /** distinct nouns in a 500-noun sample; NaN when they have said fewer */
  vocabularyRichness: number;
}

const QUESTION = /[?？]/;
const EXCLAMATION = /[!！]/;
const POLITE_END = /(?:요|죠|쇼|습니다|ㅂ니다|십시오|옵니다)[.!?~♡♥ㅋㅎ\s]*$/;
/** Consonants only, at least one of them not laughter: ㅋㅋㅋ is not an abbreviation. */
const ALL_CONSONANTS = /^(?=.*[ㄱ-ㅊㅌㅍ])[ㄱ-ㅎ\s.,!?~]+$/;

export function analyzeStyle(
  view: View,
  speakerCount: number,
  roles: SessionRoles,
  replies: ReplyReport,
  laughRate: number[],
  vocabulary: Float64Array,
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
  const night = new Uint32Array(speakerCount);
  const morning = new Uint32Array(speakerCount);
  const bursts = new Uint32Array(speakerCount);

  let prevSpeaker = -1;
  let prevTs = Number.NEGATIVE_INFINITY;
  for (let k = 0; k < idx.length; k++) {
    const i = idx[k];
    const s = corpus.speaker[i];
    const kind = corpus.kind[i];
    messages[s]++;

    // A burst is one uninterrupted run; counting runs lets us divide messages
    // by runs to get "도배 지수" without another pass. A lull ends it too: two
    // messages a day apart that nobody answered are not a flood.
    if (s !== prevSpeaker || corpus.ts[i] - prevTs > SESSION_GAP_MS) bursts[s]++;
    prevSpeaker = s;
    prevTs = corpus.ts[i];

    const hour = new Date(corpus.ts[i]).getHours();
    if (hour < 6) night[s]++;
    else if (hour < 12) morning[s]++;

    if (kind === Kind.Emoticon) emoticons[s]++;
    else if (kind === Kind.Photo || kind === Kind.Video) photos[s]++;
    else if (kind === Kind.Link) links[s]++;

    if (isMedia(kind) || kind === Kind.Link) continue;

    // An address is not something they wrote, and its `?` asks nothing.
    const text = withoutLinks(messageText(corpus, i)).trim();
    if (text === "") continue;
    textMessages[s]++;
    charTotal[s] += text.length;
    if (QUESTION.test(text)) questions[s]++;
    if (EXCLAMATION.test(text)) exclamations[s]++;
    if (text.length <= 3) shorts[s]++;
    if (POLITE_END.test(text)) polite[s]++;
    if (ALL_CONSONANTS.test(text)) chosung[s]++;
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
      politeRate: rate(polite[s], t),
      chosungRate: rate(chosung[s], t),
      nightRate: rate(night[s], m),
      morningRate: rate(morning[s], m),
      openerRate: rate(roles.opener[s], roles.sessions),
      closerRate: rate(roles.closer[s], roles.sessions),
      replyMedian: replies.perSpeaker[s]?.median ?? Number.NaN,
      replyWithin1min: replies.perSpeaker[s]?.within1min ?? Number.NaN,
      laughRate: laughRate[s] ?? 0,
      vocabularyRichness: vocabulary[s],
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
    caption: "메시지",
    metric: (t) => t.messages,
    format: (t) => `${t.messages.toLocaleString("ko-KR")}개`,
  },
  {
    id: "questioner",
    label: "질문왕",
    caption: "물음표",
    metric: (t) => t.questionRate,
    format: (t) => pct(t.questionRate),
  },
  {
    id: "curt",
    label: "단답왕",
    caption: "세 글자 이하",
    metric: (t) => t.shortRate,
    format: (t) => pct(t.shortRate),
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
    format: (t) => pct(t.nightRate),
  },
  {
    id: "lark",
    label: "얼리버드",
    caption: "6시부터 12시까지",
    metric: (t) => t.morningRate,
    format: (t) => pct(t.morningRate),
  },
  {
    id: "quick",
    label: "답장요정",
    caption: "1분 안에 답장",
    // Ranked on the within-a-minute share rather than the median: txt exports
    // only carry minute resolution, so medians there tie at zero and the title
    // would go to whoever happens to be first in the list.
    metric: (t) => t.replyWithin1min,
    format: (t) => pct(t.replyWithin1min),
  },
  {
    id: "starter",
    label: "대화시동인",
    caption: "먼저 시작한 대화",
    metric: (t) => t.openerRate,
    format: (t) => pct(t.openerRate),
  },
  {
    id: "closer",
    label: "마무리요정",
    caption: "마지막으로 말한 대화",
    metric: (t) => t.closerRate,
    format: (t) => pct(t.closerRate),
  },
  {
    id: "emoticon",
    label: "이모티콘 장인",
    caption: "이모티콘",
    metric: (t) => t.emoticonRate,
    format: (t) => pct(t.emoticonRate),
  },
  {
    id: "photographer",
    label: "사진사",
    caption: "사진, 동영상",
    metric: (t) => t.photoRate,
    format: (t) => pct(t.photoRate),
  },
  {
    id: "curator",
    label: "링크수집가",
    caption: "링크",
    metric: (t) => t.linkRate,
    format: (t) => pct(t.linkRate),
  },
  {
    id: "polite",
    label: "존댓말러",
    caption: "존댓말",
    metric: (t) => t.politeRate,
    format: (t) => pct(t.politeRate),
  },
  {
    id: "chosung",
    label: "초성러",
    caption: "초성만 쓴 메시지",
    metric: (t) => t.chosungRate,
    format: (t) => pct(t.chosungRate),
  },
  {
    id: "laugh",
    label: "웃음부자",
    caption: "ㅋ, ㅎ",
    metric: (t) => t.laughRate,
    format: (t) => pct(t.laughRate),
  },
  {
    id: "lexicon",
    label: "어휘부자",
    caption: "단어 500개당",
    metric: (t) => t.vocabularyRichness,
    format: (t) => `${t.vocabularyRichness.toFixed(0)}종`,
  },
];

export interface AwardedTitle {
  id: string;
  label: string;
  caption: string;
  speaker: number;
  value: string;
}

/** Fewer messages than this and a person is not in the running for a title. */
export function titleFloor(totalMessages: number): number {
  return Math.max(20, Math.floor(totalMessages * 0.01));
}

/**
 * Each title goes to whoever tops its metric. A floor on message count keeps a
 * three-message lurker from becoming 질문왕 on the strength of one "?". A shared
 * first place goes to nobody.
 */
export function awardTitles(traits: SpeakerTraits[], totalMessages: number): AwardedTitle[] {
  const floor = titleFloor(totalMessages);
  const pool = traits.filter((t) => t.messages >= floor);
  // First of one is no contest.
  if (pool.length < 2) return [];

  const out: AwardedTitle[] = [];
  for (const def of TITLES) {
    let best: SpeakerTraits | null = null;
    let tied = false;
    let bestValue = def.lowerWins ? Infinity : -Infinity;

    for (const t of pool) {
      const v = def.metric(t);
      if (!Number.isFinite(v)) continue;
      if (def.lowerWins ? v < bestValue : v > bestValue) {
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
