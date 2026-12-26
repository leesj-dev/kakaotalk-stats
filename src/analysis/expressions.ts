import { isWritten, messageText, withoutLinks } from "../parser";
import { monthIndex } from "./dates";
import { laughterRuns } from "./tokenize";
import type { View } from "./view";

/**
 * What people express, counted by the words they express it with.
 *
 * Other analysers score every message from negative to positive. That score is
 * unreliable for Korean chat (`미쳤다` is praise, `죽겠다` is hunger), and a reader
 * cannot check it. A count of messages that contain 고마워 can be checked.
 */
export const EXPRESSIONS = [
  {
    id: "laugh",
    label: "웃음",
    example: "ㅋㅋ, ㅎㅎ",
    test: { test: (text: string) => laughterRuns(text).length > 0 || text.includes("푸하하") },
  },
  { id: "tears", label: "울음", example: "ㅠㅠ, ㅜㅜ", test: /[ㅠㅜ]/ },
  {
    id: "surprise",
    label: "놀람",
    example: "헐, 대박, ㄷㄷ",
    test: /(?:^|\s)(?:헐|헉)(?![가-힣])|대박|ㄷㄷ|ㅁㅊ|미쳤|미친(?!듯)|실화/,
  },
  {
    id: "praise",
    label: "칭찬",
    example: "최고, 귀여워, 잘했어",
    test: /최고(?!기온|기록|점|령|조|치|속도)|멋지|멋있|멋져|잘했|대단(?!원|지|위)|천재(?!지변)|귀여|귀엽|예쁘|예뻐|이쁘|이뻐/,
  },
  {
    id: "thanks",
    label: "고마움",
    example: "고마워, 감사, ㄱㅅ",
    test: /고마[워웠운]|고맙|감사(?!원|실|팀|관|위원)|ㄱㅅ|땡큐|\bthank/i,
  },
  { id: "sorry", label: "사과", example: "미안, 죄송, ㅈㅅ", test: /미안|죄송|ㅈㅅ|쏘리|\bsorry\b/i },
  {
    id: "love",
    label: "애정",
    example: "사랑해, 하트",
    test: /사랑(?:해|한다|하는|행|함)|[♥♡❤💕💖💗🥰😍😘]|\((?:하트|뽀뽀)\)/u,
  },
  { id: "cheers", label: "축하", example: "축하해, ㅊㅋ", test: /축하|추카|ㅊㅋ/ },
  {
    id: "annoyed",
    label: "짜증",
    example: "짜증, 열받아, 킹받네",
    test: /짜증|빡[치쳐친침]|열받|(?:^|\s)화(?:나(?!무)|난|났|남(?!자))|킹받|싫어|싫다/,
  },
  {
    id: "tired",
    label: "피곤",
    example: "피곤해, 졸려, 힘들어",
    test: /피곤|졸려|졸리|졸립|힘들|(?:^|\s)지(?:쳤|쳐|친(?!구))/,
  },
] as const;

export type ExpressionId = (typeof EXPRESSIONS)[number]["id"];

export interface ExpressionReport {
  /** text messages per speaker, the denominator for every rate */
  texts: Uint32Array;
  /** expression × speaker, row-major: messages containing it */
  counts: Uint32Array;
  totals: Uint32Array;
  /** contiguous */
  months: number[];
  monthTexts: Uint32Array;
  /** month × expression, row-major */
  byMonth: Uint32Array;
}

export function analyzeExpressions(view: View, speakerCount: number): ExpressionReport {
  const { idx, corpus } = view;
  const E = EXPRESSIONS.length;
  const from = idx.length === 0 ? 0 : monthIndex(corpus.ts[idx[0]]);
  const to = idx.length === 0 ? -1 : monthIndex(corpus.ts[idx[idx.length - 1]]);
  const months = Array.from({ length: to - from + 1 }, (_, m) => from + m);

  const texts = new Uint32Array(speakerCount);
  const counts = new Uint32Array(E * speakerCount);
  const totals = new Uint32Array(E);
  const monthTexts = new Uint32Array(months.length);
  const byMonth = new Uint32Array(months.length * E);

  for (const i of idx) {
    if (!isWritten(corpus.kind[i])) continue;
    const s = corpus.speaker[i];
    const m = monthIndex(corpus.ts[i]) - from;
    const text = withoutLinks(messageText(corpus, i));
    texts[s]++;
    monthTexts[m]++;
    for (let e = 0; e < E; e++) {
      if (!EXPRESSIONS[e].test.test(text)) continue;
      counts[e * speakerCount + s]++;
      totals[e]++;
      byMonth[m * E + e]++;
    }
  }

  return { texts, counts, totals, months, monthTexts, byMonth };
}
