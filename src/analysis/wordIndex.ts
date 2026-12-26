import { isWritten, messageText, type Corpus } from "../parser";
import { STOPWORDS } from "./stopwords.ko";
import { normalizeForTokens } from "./tokenize";
import type { View } from "./view";

/** Longer bodies are pasted notices and articles, not anyone's own words. */
const MAX_LENGTH = 300;

/** Whether message `i` is somebody's own words, the only place a craze can live. */
export function isOwnWords(corpus: Corpus, i: number): boolean {
  return isWritten(corpus.kind[i]) && corpus.textOff[i + 1] - corpus.textOff[i] <= MAX_LENGTH;
}

/** One person repeating a word all day counts this many times. */
export const DAILY_CAP = 3;

const LAUGHTER = /[ㅋㅎㅠㅜㅡ]+/g;
const CHUNK = /[\p{L}\p{N}]+/gu;
const NUMBERISH = /^\d+[가-힣]{0,2}$/;

/**
 * Every eojeol as written. `joined` when it follows the one before it directly:
 * the two closed up make `폼 미쳤다` and `폼미쳤다` one.
 */
export function eachWord(text: string, visit: (word: string, joined: boolean) => void): void {
  const body = normalizeForTokens(text, { keepJamo: true }).replace(LAUGHTER, " \n ");

  for (const line of body.split(/[\n.,!?~…;:()[\]"“”]+/)) {
    let joined = false;
    for (const [chunk] of line.matchAll(CHUNK)) {
      const word = chunk.toLowerCase();
      if (NUMBERISH.test(word)) {
        joined = false;
        continue;
      }
      visit(word, joined);
      joined = true;
    }
  }
}

/** The words of every message in a view that is somebody's own. */
export interface WordIndex {
  /** the messages, ascending */
  own: Uint32Array;
  /** `words` of `own[k]` are `start[k]` to `start[k + 1]` */
  start: Uint32Array;
  /** offsets into `vocabulary` */
  words: Uint32Array;
  joined: Uint8Array;
  vocabulary: string[];
}

function indexWords(view: View): WordIndex {
  const { idx, corpus } = view;
  const own = idx.filter((i) => isOwnWords(corpus, i));
  const start = new Uint32Array(own.length + 1);
  const words: number[] = [];
  const joined: number[] = [];
  const idOf = new Map<string, number>();
  for (let k = 0; k < own.length; k++) {
    eachWord(messageText(corpus, own[k]), (word, follows) => {
      let id = idOf.get(word);
      if (id === undefined) idOf.set(word, (id = idOf.size));
      words.push(id);
      joined.push(follows ? 1 : 0);
    });
    start[k + 1] = words.length;
  }
  return { own, start, words: Uint32Array.from(words), joined: Uint8Array.from(joined), vocabulary: [...idOf.keys()] };
}

/**
 * The last index made for a room. A report over the whole history asks three
 * times over: for the words to teach the analyser, for the crazes themselves,
 * and for who took a word up from whom.
 */
const latest = new WeakMap<Corpus, { idx: Uint32Array; index: WordIndex }>();

export function wordIndexOf(view: View): WordIndex {
  const { corpus, idx } = view;
  const known = latest.get(corpus);
  if (known !== undefined && known.idx.length === idx.length && known.idx.every((i, k) => i === idx[k]))
    return known.index;
  const index = indexWords(view);
  latest.set(corpus, { idx, index });
  return index;
}

/** One syllable or a stopword is too common to stand alone, but may open a phrase: `폼 미쳤다`. */
export const standsAlone = (word: string) => word.length > 1 && !STOPWORDS.has(word);

/** 홍길동 is also called 길동, 길동이 and 길동아; none of those is a craze. */
export function nameKeys(speakers: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const name of speakers) {
    for (const part of name.toLowerCase().split(/\s+/)) {
      out.add(part);
      if (/^[가-힣]{3}$/.test(part)) {
        const given = part.slice(1);
        for (const form of [given, `${given}이`, `${given}아`, `${given}야`]) out.add(form);
      }
    }
  }
  return out;
}
