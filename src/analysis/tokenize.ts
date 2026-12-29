import { isPredicate, plainEndings } from "./endings";
import { JOSA_SUFFIXES, KEEP_SINGLE, PROTECTED_NOUNS, STOPWORDS } from "./stopwords.ko";
import { asAdverb, asPredicate, onlyNouns, plainWord } from "./wordClass";

/**
 * Korean word extraction.
 *
 * A morphological analyser (garu-ko, MIT, ~1.8 MB of WASM + model) segments the
 * text and we keep the nouns, adverbs, verbs and adjectives, so 학교, 학교에 and 학교는 count as one
 * word. If the WASM fails to load (old browser, blocked asset), a rule-based
 * particle stripper takes over so the feature degrades instead of disappearing.
 */

/**
 * What a room shows about a word. `certain`: its particles leave no doubt.
 * `root`: it takes 하다, as 쉰기방기 does in 쉰기방기하네.
 */
export type NounEvidence = "likely" | "certain" | "root";

export type TokenizerMode = "morph" | "rule";

export interface Tokenizer {
  readonly mode: TokenizerMode;
  /** Nouns worth counting, already normalised and stopword-filtered. */
  nouns(text: string): readonly string[];
  /** The nouns and, marked as in `wordClass.ts`, the adverbs, verbs and adjectives. */
  words(text: string): readonly string[];
  /**
   * Is this a dictionary noun, some other ordinary word, or something the
   * dictionary has never seen? The rule tokenizer has no dictionary, so there
   * everything is new.
   */
  lexicon(word: string): "noun" | "ordinary" | "new";
  /**
   * Given a word that takes noun particles or 하다: does the analyser miss it, or
   * break it up? `certain` evidence overrules a predicate reading (비피시이오 as
   * 비피시 + 이오). Absent on a tokenizer that has no analyser. See `roomWords.ts`.
   */
  breaksNoun?(word: string, evidence: NounEvidence): boolean;
  /**
   * Replace the words that must survive as one token: names, and what `buzz.ts`
   * and `roomWords.ts` found.
   */
  learn(words: readonly string[]): void;
  /** Drop the cache and free the WASM instance. */
  release(): void;
}

/** Reads the nouns of message `i`, whose words are `text`. */
export interface NounReader {
  readonly mode: Tokenizer["mode"];
  nouns(text: string, i: number): readonly string[];
  words(text: string, i: number): readonly string[];
}

/** Spelled without regard to spacing or case. */
export const closeUp = (text: string) => text.replace(/\s+/g, "").toLowerCase();

/** `#@이름#`, `#@기타#`, `#@계정#` … KakaoTalk's own anonymiser output. */
const ANON_TOKEN = /#@[^#]{0,24}#/g;
const URL_LIKE = /(?:https?:\/\/|www\.)[^\s]+/gi;
/** Takes a run of letters whole, address or not: looking for the @ from every letter in turn is quadratic. */
const MAYBE_EMAIL = /[\w.+-]+(?:@[\w-]+\.[\w.]+)?/g;
const withoutEmails = (text: string) =>
  text.includes("@") ? text.replace(MAYBE_EMAIL, (run) => (run.includes("@") ? " " : run)) : text;
const WEB_PREFIX = /\[Web발신\]/g;
/** `(하트)`, `(굿)` … KakaoTalk's built-in emoticons, exported as their names. */
export const TEXT_EMOTICON =
  /\((?:하트|하하|우와|심각|힘듦|흑흑|아잉|찡긋|뿌듯|깜짝|빠직|짜증|제발|씨익|신나|헉|열받아|흥|감동|뽀뽀|멘붕|정색|쑥스|꺄아|좋아|굿|훌쩍|허걱|부르르|푸하하|발그레|수줍|컴온|졸려|미소|윙크|방긋|반함|눈물|절규|크크|메롱|잘자|잘난척|헤롱|놀람|아픔|당황|풍선껌|버럭|부끄|궁금|흡족|깜찍|으으|민망|곤란|잠|행복|안도|우웩|외계인|외계인녀|공포|근심|악마|썩소|쳇|야호|좌절|삐침|실망|별|브이|오케이|최고|최악|그만|땀|알약|밥|커피|맥주|소주|와인|치킨|축하|음표|선물|케익|촛불|컵케익a|컵케익b|해|구름|비|눈|똥|근조|딸기|호박|입술|야옹|돈|담배|축구|야구|농구|당구|골프|카톡|꽃|총|크리스마스|콜)\)/g;
/** Standalone jamo runs: ㅋㅋㅋ, ㅎㅎ, ㅠㅠ, ㅇㅇ, ㄱㅅ … */
const JAMO_RUN = /[ㄱ-ㆎ]+/g;
const NUMERIC = /^[\d.,%]+$/;

/**
 * Strip the things that are never words before the analyser sees them, such as
 * the `#@이름#` of an anonymised export.
 */
export function normalizeForTokens(text: string, opts: { keepJamo?: boolean } = {}): string {
  const out = withoutEmails(text.replace(ANON_TOKEN, " ").replace(URL_LIKE, " "))
    .replace(WEB_PREFIX, " ")
    .replace(TEXT_EMOTICON, " ");
  return opts.keepJamo === true ? out : out.replace(JAMO_RUN, " ");
}

function keepToken(word: string): boolean {
  const token = plainWord(word);
  if (token.length === 0) return false;
  // One Latin letter is never a word; one Hangul syllable sometimes is.
  if (token.length === 1 && !KEEP_SINGLE.has(token)) return false;
  if (NUMERIC.test(token)) return false;
  if (STOPWORDS.has(token)) return false;
  // The stopword list holds English in lower case; a chat writes it any way.
  if (STOPWORDS.has(token.toLowerCase())) return false;
  return true;
}

/**
 * Chat text repeats itself heavily (ㅇㅇ, 응, 그래, 알겠어). Caching by message
 * body turns the analyser from the slowest stage into a rounding error; on a
 * 310k-message export only ~5k bodies are distinct.
 */
const CACHE_LIMIT = 200_000;

/**
 * The most text the analyser is given at once. Its time grows with the square of
 * the length: 4,000 characters take over a second, and a Windows export keeps a
 * 75,000-character paste whole, which held the progress bar at 100% for minutes.
 */
const PIECE = 1_000;

/** Cut a long text after a line, else after a word, else wherever it has to be. */
export function pieces(text: string): string[] {
  if (text.length <= PIECE) return [text];
  const out: string[] = [];
  let from = 0;
  while (text.length - from > PIECE) {
    const window = text.slice(from, from + PIECE);
    let size = window.lastIndexOf("\n") + 1;
    if (size < PIECE / 2) size = Math.max(size, window.search(/\s\S*$/) + 1);
    if (size === 0) size = PIECE;
    out.push(window.slice(0, size));
    from += size;
  }
  out.push(text.slice(from));
  return out;
}

interface AnalyserHooks {
  lexicon?: (word: string) => "noun" | "ordinary" | "new";
  breaksNoun?: (word: string, evidence: NounEvidence) => boolean;
  learn?: (words: readonly string[]) => void;
  dispose?: () => void;
}

class CachingTokenizer implements Tokenizer {
  readonly mode: TokenizerMode;
  private cache = new Map<string, readonly string[]>();
  private readonly extract: (normalized: string) => string[];
  private readonly hooks: AnalyserHooks;
  /** Each taught word, with what the dictionary said before it was taught. */
  private learned: ReadonlyMap<string, "noun" | "new"> = new Map();
  readonly breaksNoun?: (word: string, evidence: NounEvidence) => boolean;

  constructor(mode: TokenizerMode, extract: (normalized: string) => string[], hooks: AnalyserHooks = {}) {
    this.mode = mode;
    this.extract = extract;
    this.hooks = hooks;
    this.breaksNoun = hooks.breaksNoun;
  }

  lexicon(word: string) {
    // Teaching the analyser a word must not turn it into a dictionary word.
    const before = this.learned.get(word.replaceAll(" ", ""));
    if (before !== undefined) return before;
    return this.hooks.lexicon?.(word) ?? "new";
  }

  learn(words: readonly string[]): void {
    const wanted = new Set(words.filter((w) => w.length > 0 && !/\s/.test(w)));
    if (wanted.size === this.learned.size && [...wanted].every((w) => this.learned.has(w))) return;
    this.cache.clear();
    this.learned = new Map();
    this.hooks.learn?.([]);
    // 가을야구 is taught so that it stays whole, and is still two dictionary nouns.
    this.learned = new Map([...wanted].map((w) => [w, this.lexicon(w) === "noun" ? "noun" : "new"]));
    this.hooks.learn?.([...wanted]);
  }

  nouns(text: string): readonly string[] {
    return onlyNouns(this.words(text));
  }

  words(text: string): readonly string[] {
    const cached = this.cache.get(text);
    if (cached !== undefined) return cached;

    const normalized = normalizeForTokens(text);
    const out = normalized.trim() === "" ? EMPTY : this.read(normalized).filter(keepToken);

    if (this.cache.size < CACHE_LIMIT) this.cache.set(text, out);
    return out;
  }

  private read(normalized: string): string[] {
    const parts = pieces(normalized);
    if (parts.length === 1) return this.extract(normalized);
    // A text this long is often one line pasted over and over.
    const known = new Map<string, string[]>();
    return parts.flatMap((part) => {
      let found = known.get(part);
      if (found === undefined) known.set(part, (found = this.extract(part)));
      return found;
    });
  }

  release(): void {
    this.cache.clear();
    this.hooks.dispose?.();
  }
}

const EMPTY: readonly string[] = Object.freeze([]);

/**
 * Longest-match particle stripping. Only used when the WASM path is gone, and
 * approximate by construction — no suffix rule can tell 고양이 (a cat) from
 * 고양 + 이 (a subject marker) without a dictionary, which is the whole reason
 * the morphological analyser is the primary path.
 */
export function ruleStripJosa(word: string): string {
  if (PROTECTED_NOUNS.has(word)) return word;
  for (const suffix of JOSA_SUFFIXES) {
    if (word.length > suffix.length + 1 && word.endsWith(suffix)) {
      return word.slice(0, -suffix.length);
    }
  }
  return word;
}

const WORD_SPLIT = /[^\p{L}\p{N}]+/u;

function ruleExtract(normalized: string): string[] {
  const out: string[] = [];
  for (const raw of normalized.split(WORD_SPLIT)) {
    if (raw === "") continue;
    out.push(ruleStripJosa(raw));
  }
  return out;
}

export function createRuleTokenizer(): Tokenizer {
  return new CachingTokenizer("rule", (normalized) => ruleExtract(plainEndings(normalized)));
}

interface Morpheme {
  pos: string;
  text: string;
  /** the space-delimited word it was read in, counted in code points */
  start: number;
  end: number;
}

/**
 * Path cost above which the analyser is guessing at a word it does not know.
 * Dictionary nouns land at 32–41 (시험 34.0, 아이유 35.8), unknown ones at 48 and
 * up (중꺾마 53.0, 추구미 48.1).
 */
const UNKNOWN_COST = 45;
const NOUN = /^NN[GP]$/;
const OUTER_MARKS = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;
/** Tagged as adverbs or as nouns depending on the particle: `오늘은`, `오늘 간다`. */
const DAY_WORDS: ReadonlySet<string> = new Set(["오늘", "어제", "현재"]);
/** Dictionary gaps in every room. Untaught, 무조건 counts as 조건 and 대부분 as 부분. */
const ALWAYS_WHOLE = ["무조건", "대부분", "신기방기", "하루종일", "머시기", "뭐시기"];
/** Cost under which a word that ends in a particle really is a word and a particle. */
const PARTICLE_COST = 50;
/** Cost from which an ending is a wild guess: 비피시이오 as 비피시 + 이오 is 60, 것같더군 56. */
const ENDING_COST = 60;
const CONTENT = /^(?:NN|NR|NP|VV|VA|MAG|MAJ|MM|IC|XR|SL)/;

/**
 * The word as typed at each place in `plainEndings(text)`, after its number
 * among the words: `3:좋아용`. The endings are put right word by word, and a
 * rule that splits one leaves both halves pointing at it.
 */
function typedWords(text: string): (at: number) => string {
  const at: string[] = [];
  text.split(/(\s+)/).forEach((word, k) => {
    for (let left = Array.from(plainEndings(word)).length; left > 0; left--) at.push(`${k}:${word}`);
  });
  return (start) => at[start] ?? "";
}

/**
 * Load the WASM analyser, falling back to the rule tokenizer on any failure.
 * Never rejects — a broken analyser must not take the whole report down.
 */
export async function createTokenizer(): Promise<Tokenizer> {
  try {
    const { Garu } = await import("garu-ko");
    const garu = await Garu.load();
    const keepWhole = () => garu.addUserWords(ALWAYS_WHOLE.map((surface) => ({ surface, pos: "NNG" as const })));
    // `analyze` is typed as returning N-best results when topN > 1; we never
    // pass topN, so the single-result branch is the only one reachable.
    const analyze = (text: string) => garu.analyze(text) as { tokens: Morpheme[]; score: number };

    /**
     * `buzz.ts` ranks written forms, and an ending that caught on is one of
     * them. Taught as a noun, 하셩 is then cut out of every 수고하셩.
     */
    const isNounLike = (word: string) => {
      if (!/[가-힣]/.test(word)) return true;
      if (isPredicate(word) || plainEndings(word) !== word) return false;
      const { tokens, score } = analyze(word);
      const last = tokens[tokens.length - 1];
      if (last === undefined || (score < ENDING_COST && /^(?:E|VCP|VX)/.test(last.pos))) return false;
      // 호무란 as 호무라 + ㄴ. 그건 and 이건 start with a pronoun.
      if (last.text === "ㄴ" && NOUN.test(tokens[0].pos)) return true;
      if (score < PARTICLE_COST && tokens.some((t) => t.pos.startsWith("J"))) return false;
      return tokens.some((t) => !/^(?:NNB|XSN|J)/.test(t.pos));
    };

    /** 귀하 is also the stem of 귀하다, and `귀하죠` is still about 귀하. */
    let taught: ReadonlySet<string> = new Set();

    const known = (word: string) => analyze(word).score < UNKNOWN_COST;

    const tokenizer = new CachingTokenizer(
      "morph",
      (normalized) => {
        // The analyser needs the usual endings to know a verb; what is counted is what was typed.
        const plain = plainEndings(normalized);
        if (plain.trim() === "") return [];
        const out: string[] = [];
        let half = "";
        let counted = false;
        let typed: ((at: number) => string) | undefined;
        /** the last predicate counted: 들어갔다 holds two verbs and is one word */
        let last = "";
        for (const token of analyze(plain).tokens) {
          // Teaching 대부분 does not stop 대 + 부분, however high its weight.
          const whole = half + token.text;
          const joins =
            whole !== token.text && (taught.has(whole) || ALWAYS_WHOLE.includes(whole)) && plain.includes(whole);
          half = token.pos === "XPN" || NOUN.test(token.pos) ? token.text : "";
          if (joins) {
            if (counted) out.pop();
            out.push(whole);
            counted = false;
            half = "";
            continue;
          }
          const counts = NOUN.test(token.pos)
            ? !isPredicate(token.text)
            : token.pos === "SL" || DAY_WORDS.has(token.text) || taught.has(token.text);
          counted = counts;
          if (counts) out.push(token.text);
          else if (token.pos === "MAG") out.push(asAdverb(token.text));
          else if (/^V[VA]/.test(token.pos)) {
            typed ??= typedWords(normalized);
            const word = typed(token.start);
            if (word !== last) out.push(asPredicate(word.slice(word.indexOf(":") + 1).replace(OUTER_MARKS, "")));
            last = word;
          }
        }
        return out;
      },
      {
        lexicon(word) {
          if (/[ㄱ-ㆎ]/.test(word)) return "new";
          if (/^[a-z0-9 ]+$/i.test(word)) return "noun";
          const tokens = word.split(" ").flatMap((part) => analyze(part).tokens);
          const content = tokens.filter((t) => CONTENT.test(t.pos));
          if (content.every((t) => NOUN.test(t.pos))) {
            return content.length > 0 && content.every((t) => t.text.length > 1 && known(t.text)) ? "noun" : "new";
          }
          // 갓생 comes back as an adverb plus a noun suffix, which no real word is.
          return content.length <= 1 && !tokens.some((t) => t.pos === "XSN") ? "ordinary" : "new";
        },
        breaksNoun(word, evidence) {
          const { tokens, score } = analyze(word);
          // A guess in isolation may be cut differently inside a sentence.
          if (tokens.length === 1)
            return NOUN.test(tokens[0].pos) ? score >= UNKNOWN_COST : /^V[VA]$/.test(tokens[0].pos);
          if (/[들적님씨째]$/.test(word)) return false;
          // 호무란 as 호무라 + ㄴ: no particle is a bare consonant after a noun like this.
          if (tokens.length === 2 && NOUN.test(tokens[0].pos) && tokens[1].text === "ㄴ") return true;
          // 적확하다 is 적(suffix) + 확(adverb) to the analyser. 좋아하다 and 체포당하다 are verbs through and through.
          if (evidence === "root")
            return !word.endsWith("당") && !tokens.some((t) => /^(?:V|E|J|NP|NR|IC)/.test(t.pos));
          if (evidence === "certain")
            return !/^(?:NP|NR|NNB|MM|SN)$/.test(tokens[0].pos) && !tokens.some((t) => /^(?:J|ET|EC|EP)/.test(t.pos));
          return tokens.every((t) => /^(?:NN|XPN|XSN|XR)/.test(t.pos)) && tokens.some((t) => /^NN[GP]/.test(t.pos));
        },
        learn(words) {
          garu.clearUserWords();
          keepWhole();
          const nouns = words.filter(isNounLike);
          taught = new Set(nouns);
          garu.addUserWords(nouns.map((surface) => ({ surface, pos: "NNP" as const })));
        },
        dispose: () => garu.destroy(),
      },
    );
    keepWhole();
    return tokenizer;
  } catch {
    return createRuleTokenizer();
  }
}

/**
 * Runs of a repeated laughter jamo, e.g. ㅋㅋㅋㅋ → 4. ㅠ and ㅜ are not laughter,
 * and neither is the lone ㅋ or ㅎ of an abbreviation: ㅇㅋ, ㅎㅇ, ㅊㅋ.
 */
export function laughterRuns(text: string): Array<{ head: string; length: number }> {
  const out: Array<{ head: string; length: number }> = [];
  if (!/[ㅋㅎ]/.test(text)) return out;
  const consonant = (at: number) => /[ㄱ-ㅊㅌㅍ]/.test(text.charAt(at));
  for (const { 0: run, index } of text.matchAll(/([ㅋㅎ])\1*/g)) {
    if (run.length === 1 && (consonant(index - 1) || consonant(index + 1))) continue;
    out.push({ head: run[0], length: run.length });
  }
  return out;
}
