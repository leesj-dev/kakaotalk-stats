import { isWritten, Kind, messageText, withoutLinks } from "../parser";
import { hourOf } from "./dates";
import type { ReplyReport } from "./replies";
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

export function analyzeTraits(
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

    const hour = hourOf(corpus.ts[i]);
    if (hour < 6) night[s]++;
    else if (hour < 12) morning[s]++;

    if (kind === Kind.Emoticon) emoticons[s]++;
    else if (kind === Kind.Photo || kind === Kind.Video) photos[s]++;
    else if (kind === Kind.Link) links[s]++;

    if (!isWritten(kind)) continue;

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
      replyMedian: replies.bySpeaker[s]?.median ?? Number.NaN,
      replyWithin1min: replies.bySpeaker[s]?.within1min ?? Number.NaN,
      laughRate: laughRate[s] ?? 0,
      vocabularyRichness: vocabulary[s],
    });
  }

  return out;
}
