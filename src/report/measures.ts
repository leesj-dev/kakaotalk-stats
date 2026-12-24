import type { Report, SpeakerTraits } from "../analysis";
import { formatReplyTime } from "../analysis";
import { count, pct } from "./useSpeakers";

export interface Measure {
  key: string;
  label: string;
  hint?: string;
  get: (report: Report, t: SpeakerTraits) => number;
  format: (v: number, report: Report) => string;
  /** Not a contest: the shorter value is the better one, so the bar would mislead. */
  noBar?: boolean;
}

export const share = (v: number) => pct(v, v < 0.1 ? 1 : 0);
export const days = (v: number) => `${count(v)}일`;

/** Share of a person's messages sent from one hour up to another. */
function hoursShare(report: Report, t: SpeakerTraits, from: number, to: number): number {
  let sent = 0;
  for (let h = from; h < to; h++) sent += report.time.byHourBySpeaker[h * report.speakers.length + t.speaker];
  return t.messages === 0 ? 0 : sent / t.messages;
}

/** Everything one person can be compared to another on. */
export const MEASURES: Measure[] = [
  { key: "messages", label: "메시지", get: (_, t) => t.messages, format: (v) => `${count(v)}개` },
  { key: "days", label: "말한 날", get: (r, t) => r.moments.attendance[t.speaker].days, format: days },
  { key: "length", label: "평균 길이", get: (_, t) => t.meanLength, format: (v) => `${v.toFixed(1)}자` },
  { key: "burst", label: "이어서 보낸 메시지", hint: "한 번에 평균", get: (_, t) => t.burstIndex, format: (v) => `${v.toFixed(1)}개` },
  { key: "short", label: "세 글자 이하", get: (_, t) => t.shortRate, format: share },
  { key: "question", label: "물음표", get: (_, t) => t.questionRate, format: share },
  { key: "exclaim", label: "느낌표", get: (_, t) => t.exclamationRate, format: share },
  { key: "laugh", label: "ㅋ, ㅎ", get: (_, t) => t.laughRate, format: share },
  { key: "tears", label: "ㅠ, ㅜ", get: (r, t) => r.words?.laughter[t.speaker].tearRate ?? Number.NaN, format: share },
  { key: "polite", label: "존댓말", get: (_, t) => t.politeRate, format: share },
  { key: "chosung", label: "초성만", hint: "ㅇㅇ, ㄱㄱ", get: (_, t) => t.chosungRate, format: share },
  { key: "emoticon", label: "이모티콘", get: (_, t) => t.emoticonRate, format: share },
  { key: "photo", label: "사진, 동영상", get: (_, t) => t.photoRate, format: share },
  { key: "link", label: "링크", get: (_, t) => t.linkRate, format: share },
  { key: "vocabulary", label: "어휘", hint: "단어 500개 중 서로 다른 단어", get: (_, t) => t.vocabularyRichness, format: (v) => `${v.toFixed(0)}종` },
  { key: "night", label: "0~6시", get: (_, t) => t.nightRate, format: share },
  { key: "morning", label: "6~12시", get: (_, t) => t.morningRate, format: share },
  { key: "daytime", label: "12~18시", get: (r, t) => hoursShare(r, t, 12, 18), format: share },
  { key: "evening", label: "18~24시", get: (r, t) => hoursShare(r, t, 18, 24), format: share },
  { key: "opener", label: "대화 시작", get: (_, t) => t.openerRate, format: share },
  { key: "closer", label: "마지막 말", get: (_, t) => t.closerRate, format: share },
  { key: "fast", label: "1분 안에 답장", get: (_, t) => t.replyWithin1min, format: share },
  { key: "reply", label: "답장 중앙값", get: (_, t) => t.replyMedian, format: (v, r) => formatReplyTime(v, r.replies.resolutionMs), noBar: true },
];
