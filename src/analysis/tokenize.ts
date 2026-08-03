import { JOSA_SUFFIXES, KEEP_SINGLE, PROTECTED_NOUNS, STOPWORDS } from "./stopwords.ko";

/**
 * Korean word extraction.
 *
 * This is the fix for the complaint that drove the rewrite. v1's entire
 * tokenizer was one line — `message.split(" ")` — so 학교, 학교에, 학교에서,
 * 학교가 and 학교는 were five separate entries in the keyword chart, and
 * punctuation rode along with every word.
 *
 * Here a morphological analyser (garu-ko, MIT, ~1.8 MB of WASM + model) segments
 * the text and we keep only the noun morphemes. If the WASM fails to load —
 * old browser, blocked asset, whatever — a rule-based particle stripper takes
 * over so the feature degrades instead of disappearing.
 */

export type TokenizerMode = "morph" | "rule";

export interface Tokenizer {
  readonly mode: TokenizerMode;
  /** Nouns worth counting, already normalised and stopword-filtered. */
  nouns(text: string): readonly string[];
  /** Drop the cache and free the WASM instance. */
  release(): void;
}

/** `#@이름#`, `#@기타#`, `#@계정#` … KakaoTalk's own anonymiser output. */
const ANON_TOKEN = /#@[^#]{0,24}#/g;
const URL_LIKE = /(?:https?:\/\/|www\.)[^\s]+/gi;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/g;
const WEB_PREFIX = /\[Web발신\]/g;
/** Standalone jamo runs: ㅋㅋㅋ, ㅎㅎ, ㅠㅠ, ㅇㅇ, ㄱㅅ … */
const JAMO_RUN = /[ㄱ-ㆎ]+/g;
const NUMERIC = /^[\d.,%]+$/;

/**
 * Strip the things that are never words before the analyser sees them. v1 fed
 * `#@이름#가` straight into its keyword counts.
 */
export function normalizeForTokens(text: string): string {
  return text
    .replace(ANON_TOKEN, " ")
    .replace(URL_LIKE, " ")
    .replace(EMAIL, " ")
    .replace(WEB_PREFIX, " ")
    .replace(JAMO_RUN, " ");
}

function keepToken(token: string): boolean {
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

class CachingTokenizer implements Tokenizer {
  readonly mode: TokenizerMode;
  private cache = new Map<string, readonly string[]>();
  private readonly extract: (normalized: string) => string[];
  private readonly dispose?: () => void;

  constructor(
    mode: TokenizerMode,
    extract: (normalized: string) => string[],
    dispose?: () => void,
  ) {
    this.mode = mode;
    this.extract = extract;
    this.dispose = dispose;
  }

  nouns(text: string): readonly string[] {
    const cached = this.cache.get(text);
    if (cached !== undefined) return cached;

    const normalized = normalizeForTokens(text);
    const out = normalized.trim() === "" ? EMPTY : this.extract(normalized).filter(keepToken);

    if (this.cache.size < CACHE_LIMIT) this.cache.set(text, out);
    return out;
  }

  release(): void {
    this.cache.clear();
    this.dispose?.();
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
  return new CachingTokenizer("rule", ruleExtract);
}

export interface MorphOptions {
  /** Registered as proper nouns so `가온이랑` segments as 가온 + 이랑. */
  properNouns?: readonly string[];
}

/**
 * Load the WASM analyser, falling back to the rule tokenizer on any failure.
 * Never rejects — a broken analyser must not take the whole report down.
 */
export async function createTokenizer(opts: MorphOptions = {}): Promise<Tokenizer> {
  try {
    const { Garu } = await import("garu-ko");
    const garu = await Garu.load();

    const names = (opts.properNouns ?? []).filter((n) => n.length > 0 && !n.includes(" "));
    if (names.length > 0) {
      garu.addUserWords(names.map((surface) => ({ surface, pos: "NNP" as const })));
    }

    return new CachingTokenizer(
      "morph",
      (normalized) => {
        // `analyze` is typed as returning N-best results when topN > 1; we never
        // pass topN, so the single-result branch is the only one reachable.
        const result = garu.analyze(normalized) as { tokens: Array<{ pos: string; text: string }> };
        const out: string[] = [];
        for (const token of result.tokens) {
          if (token.pos === "NNG" || token.pos === "NNP" || token.pos === "SL") {
            out.push(token.text);
          }
        }
        return out;
      },
      () => garu.destroy(),
    );
  } catch {
    return createRuleTokenizer();
  }
}

/** Longest run of a repeated laughter/lament jamo, e.g. ㅋㅋㅋㅋ → 4. */
export function laughterRuns(text: string): Array<{ head: string; length: number }> {
  const out: Array<{ head: string; length: number }> = [];
  const matches = text.match(/([ㅋㅎㅠㅜ])\1*/g);
  if (matches === null) return out;
  for (const run of matches) out.push({ head: run[0], length: run.length });
  return out;
}
