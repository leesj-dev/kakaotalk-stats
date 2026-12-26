/**
 * Playful sentence endings, put back into the spelling the analyser knows.
 *
 * It has no entry for 먹었어용 or 해보숑, and its guess for anything unknown is
 * "noun": 먹었어용 came back as 먹 + 었 + 어용, the real noun 어용(御用), and one
 * room's most used words were 어용, 하셩 and 보숑. A stopword cannot fix that:
 * it would hide the real 어용 and still count 좋아용, 군용 and 합니당.
 *
 * Every rule looks at the syllable before the ending, because the endings are
 * also how nouns end: 내용, 식당, 특징, 감염.
 */

const HANGUL = "가-힣";
const END = `(?![${HANGUL}])`;
const FINALS = 28;
const SSANG_SIOT = 20;
const RIEUL = 8;

const finalOf = (syllable: string): number => {
  const at = syllable.charCodeAt(0) - 0xac00;
  return at < 0 || at > 11171 ? -1 : at % FINALS;
};

/** Every syllable with this final consonant, as a character class body. */
const withFinal = (final: number): string => {
  let out = "";
  for (let at = final; at < 11172; at += FINALS) out += String.fromCharCode(0xac00 + at);
  return out;
};

const PAST = withFinal(SSANG_SIOT);
const FUTURE = withFinal(RIEUL);

/** What stands before 요. The lookbehinds spare 영어용, 유아용, 샤워용, 면세용, 항해용. */
const BEFORE_YO = [
  `[${HANGUL}](?<![영언국]|독일|일본)어`,
  `[${HANGUL}](?<![유육치소])아`,
  `(?<!항)해`,
  `(?<![파샤타])워`,
  `(?<![과면납])세`,
  `(?<!서)예`,
  `(?:[${PAST}]|[${HANGUL}](?:하|렇|는|이|쁘|은|한))군`,
  `[${PAST}하이렇맞좋]지`,
  `[${FUTURE}]래`,
  `[는은인한던운]데`,
  `[${FUTURE}]게`,
  `[${FUTURE}]까`,
  "몰라|바빠|나빠|아파|고파|려|져|네|나|에|죠|뻐|돼|줘|봐|와|든",
].join("|");

/** `needs`: text without any of these cannot match, and most of a chat has none. */
type Rule = [needs: string[], from: RegExp, to: string];

const RULES: readonly Rule[] = [
  [["용", "염", "욤", "욥", "여"], new RegExp(`(${BEFORE_YO})[용염욤욥여]${END}`, "g"), "$1요"],
  [["죵"], new RegExp(`(?<=[${HANGUL}])죵${END}`, "g"), "죠"],
  // 하셩, 해보숑. 빠숑, 비숑 and 할루시네이숑 are nouns.
  [["셩"], new RegExp(`(?<=[${HANGUL}])셩${END}`, "g"), "십시오"],
  [["숑"], new RegExp(`(?<=[하보가주오사으되시내쓰마])숑${END}`, "g"), "십시오"],
  [["셈"], new RegExp(`(?<=[하보오주으두꾸])셈${END}`, "g"), "십시오"],
  // The analyser reads 가세요 as the noun 가세(家勢), and 가십시오 correctly.
  [["가세요"], new RegExp(`가세요${END}`, "g"), "가십시오"],
  [["당"], new RegExp(`(?<=[${PAST}])[슴습]당${END}`, "g"), "습니다"],
  [["당"], new RegExp(`(?<=[${PAST}니같싶좋많없싫]|[${HANGUL}](?:한|된|는))당${END}`, "g"), "다"],
  [["징"], new RegExp(`(?<=[${PAST}하되렇맞좋않])징${END}`, "g"), "지"],
  [["뎅"], new RegExp(`(?<=[는은인한던운])뎅${END}`, "g"), "데"],
  [["넹"], new RegExp(`(?<=[${HANGUL}])넹${END}`, "g"), "네"],
  [["겡"], new RegExp(`(?<=[${FUTURE}])겡${END}`, "g"), "게"],
  [["낭"], new RegExp(`(?<=[${HANGUL}]구)낭${END}`, "g"), "나"],
  [["웡"], new RegExp(`(?<=[여러까])웡${END}`, "g"), "워"],
  [["슴"], new RegExp(`(?<=[${PAST}])슴${END}`, "g"), "음"],
  // 수고하이소, 가이소
  [["이소"], new RegExp(`(?<=[하가보오주])이소${END}`, "g"), "십시오"],
  // Gyeongsang for 뭐라고 하니, which came back as the noun 카노.
  [["라카"], new RegExp(`(?<![${HANGUL}])[모머뭐]시?라카[노네나]${END}`, "g"), "뭐라고 하니"],
  [["라카"], new RegExp(`(?<=[${HANGUL}])라카[노네나]${END}`, "g"), "라고 하니"],
  // 구로하죠 is 그러하죠, not a trip to 구로.
  [["구로"], /구로(?=[하해])/g, "그러"],
];

/** Written without the space, these read as 수도(首都), 중임(重任) and 적임(適任). */
const SPACING: readonly Rule[] = [
  [["수"], new RegExp(`(?<=[${FUTURE}])(?<![실필홀철탈물별줄출])수(?=도${END}|있|없)`, "g"), " 수"],
  [["중임", "중인"], new RegExp(`중(?:임|인)${END}`, "g"), " 중 "],
  [["적임"], new RegExp(`(?<=[${HANGUL}]{2})적임${END}`, "g"), "적"],
  [["에선"], new RegExp(`(?<=[${HANGUL}])에선${END}`, "g"), "에서"],
  // 1월인가, 팬인가보군. 인가(認可), 허인가 and 비인가 stay.
  [["인가"], new RegExp(`(?<=[${HANGUL}])(?<![허비무미])인가(?:보[${HANGUL}]*)?${END}`, "g"), " "],
  // 만원 and 분만(分娩) are nouns, 5만원 and 5분만에 are amounts.
  [["만원", "천원", "억원", "분만"], /\d[\d.,]*(?:만원|천원|억원|분만)/g, " "],
  // `그에 비해` compares; nobody is talking about rain.
  [["비해", "비하"], new RegExp(`(?<![${HANGUL}])비(?:해|해서|해선|해서는|하면|하여)${END}`, "g"), " "],
];

const DRAWN_OUT = /[가-힣][아어오우으이애에]{2}/;

/** `처어어언재` → `천재`. Two drawn-out syllables or more, so that 고온 stays 고온. */
function shorten(text: string): string {
  return text.replace(/([가-힣])([아어오우으이애에]{2,})?([아-잏]?)/g, (all, head: string, drawn: string | undefined, tail: string) => {
    if (drawn === undefined || finalOf(head) !== 0) return all;
    const vowel = (s: string) => Math.floor(((s.charCodeAt(0) - 0xac00) % 588) / FINALS);
    const v = vowel(head);
    if ([...drawn].some((s) => vowel(s) !== v)) return all;
    if (tail === "") return head;
    return vowel(tail) === v ? String.fromCharCode(head.charCodeAt(0) + finalOf(tail)) : head + tail;
  });
}

export function plainEndings(text: string): string {
  if (!/[가-힣]/.test(text)) return text;
  let out = DRAWN_OUT.test(text) ? shorten(text) : text;
  for (const rules of [RULES, SPACING]) {
    for (const [needs, from, to] of rules) {
      if (needs.some((literal) => out.includes(literal))) out = out.replace(from, to);
    }
  }
  return out;
}

const VERB_TAIL =
  /(?:니다|니까|습니|네요|군요|어요|아요|에요|예요|세요|이죠|겠죠|잖아|는데|던데|인데|더군|는군|다고|라고|으로|으려|더라|라서|이라)$/;

/**
 * The analyser called it a noun, but it is a whole predicate it could not take
 * apart. No Korean noun has a syllable closed by ㅆ.
 */
export function isPredicate(noun: string): boolean {
  if (noun.length < 2 || !/^[가-힣]+$/.test(noun)) return false;
  for (const syllable of noun) if (finalOf(syllable) === SSANG_SIOT) return true;
  return noun.length > 2 && VERB_TAIL.test(noun);
}

/** Does this syllable end in a consonant? Decides between 이/가, 을/를, 은/는. */
export const isClosed = (word: string): boolean => finalOf(word.charAt(word.length - 1)) > 0;
