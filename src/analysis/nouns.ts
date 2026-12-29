import { isMedia, messageText, type Corpus } from "../parser";
import { plainEndings } from "./endings";
import { sameInitial, syllableIndex } from "./hangul";
import { closeUp, normalizeForTokens, type NounReader, type Tokenizer, type TokenizerMode } from "./tokenize";
import type { View } from "./view";
import { onlyNouns } from "./wordClass";

/**
 * The nouns, adverbs, verbs and adjectives of every message, kept with the room.
 *
 * Running the morphological analyser is nearly the whole cost of a report,
 * about half a millisecond a message, and its answer does not depend on the
 * date range or on who is left out. So each message is analysed once, and the
 * result is saved next to the corpus.
 */
export interface NounIndex {
  mode: TokenizerMode;
  /** the room's own words the analyser was taught before it read anything */
  words: string[];
  /** who was left out when `words` were looked for */
  excluded: string;
  /** by message index; a hole has not been needed yet */
  lists: Array<readonly string[] | undefined>;
}

/** Bumped when the analyser would read the same message differently; until then saved nouns stay good. */
export const NOUNS_SCHEMA = 2;

/** The index as stored: each distinct noun once, messages as offsets into ids. */
export interface PackedNouns {
  words: string[];
  excluded: string;
  vocabulary: string[];
  known: Uint8Array;
  offsets: Uint32Array;
  ids: Uint32Array;
}

const indexes = new WeakMap<Corpus, NounIndex>();

/**
 * `findWords` runs only for a room this analyser has not read before, or when
 * other people are left out: a bot's coinages are not the room's. A different
 * dictionary changes only the messages its new or dropped words are in, so the
 * rest keep their nouns.
 */
export function nounIndexOf(corpus: Corpus, mode: TokenizerMode, findWords: () => string[], excluded = ""): NounIndex {
  let index = indexes.get(corpus);
  if (index === undefined || index.mode !== mode) {
    index = { mode, words: findWords(), excluded, lists: new Array<undefined>(corpus.n).fill(undefined) };
    indexes.set(corpus, index);
  } else if (index.excluded !== excluded) {
    const words = findWords();
    const [had, has] = [new Set(index.words), new Set(words)];
    const changed = [...words.filter((w) => !had.has(w)), ...index.words.filter((w) => !has.has(w))]
      .map(closeUp)
      .filter((w) => w !== "");
    if (changed.length > 0) {
      const touched = new RegExp(changed.map(inflected).join("|"));
      for (let i = 0; i < corpus.n; i++) {
        if (index.lists[i] === undefined) continue;
        const text = messageText(corpus, i);
        if (touched.test(closeUp(text)) || touched.test(closeUp(plainEndings(normalizeForTokens(text)))))
          index.lists[i] = undefined;
      }
    }
    index.words = words;
    index.excluded = excluded;
  }
  return index;
}

/** Whether any of this room has been read, here or before it was saved. */
export const hasNouns = (corpus: Corpus): boolean => indexes.has(corpus);

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A word as it may be written. Taught 물리, the analyser also finds it in 물린다 and
 * 물렸다, so the last syllable counts as any that starts with the same consonant.
 */
function inflected(word: string): string {
  const last = syllableIndex(word.slice(-1));
  const head = escapeRegExp(word.slice(0, -1));
  if (last < 0) return head + escapeRegExp(word.slice(-1));
  return `${head}[${sameInitial(last).join("-")}]`;
}

/** A tokenizer that answers from the index and fills its holes. */
export function indexedNouns(index: NounIndex, tokenizer: Tokenizer): NounReader {
  const words = (text: string, i: number) => (index.lists[i] ??= tokenizer.words(text));
  return {
    mode: index.mode,
    words,
    nouns: (text: string, i: number) => onlyNouns(words(text, i)),
  };
}

/** How many different texts a view holds, counted no further than `enough`. */
export function distinctTexts(view: View, enough: number): number {
  const seen = new Set<string>();
  for (const i of view.idx) {
    if (isMedia(view.corpus.kind[i])) continue;
    seen.add(messageText(view.corpus, i));
    if (seen.size >= enough) break;
  }
  return seen.size;
}

/** The messages of a view nobody has read yet, by text: a chat repeats itself. */
export function unreadTexts(view: View, index: NounIndex): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const i of view.idx) {
    if (index.lists[i] !== undefined || isMedia(view.corpus.kind[i])) continue;
    const text = messageText(view.corpus, i);
    const at = out.get(text);
    if (at === undefined) out.set(text, [i]);
    else at.push(i);
  }
  return out;
}

/** Null when there is nothing worth keeping, the rule-based fallback included. */
export function packNouns(corpus: Corpus): PackedNouns | null {
  const index = indexes.get(corpus);
  if (index === undefined || index.mode !== "morph") return null;

  const idOf = new Map<string, number>();
  const known = new Uint8Array(corpus.n);
  const offsets = new Uint32Array(corpus.n + 1);
  let count = 0;
  for (const list of index.lists) count += list?.length ?? 0;
  const ids = new Uint32Array(count);
  let next = 0;
  for (let i = 0; i < corpus.n; i++) {
    const list = index.lists[i];
    if (list !== undefined) {
      known[i] = 1;
      for (const noun of list) {
        let id = idOf.get(noun);
        if (id === undefined) idOf.set(noun, (id = idOf.size));
        ids[next++] = id;
      }
    }
    offsets[i + 1] = next;
  }
  return {
    words: index.words,
    excluded: index.excluded,
    vocabulary: [...idOf.keys()],
    known,
    offsets,
    ids,
  };
}

export function restoreNouns(corpus: Corpus, packed: PackedNouns): void {
  const { words, excluded, vocabulary, known, offsets, ids } = packed;
  const lists: NounIndex["lists"] = new Array(corpus.n);
  for (let i = 0; i < corpus.n; i++) {
    lists[i] =
      known[i] === 1 ? Array.from(ids.subarray(offsets[i], offsets[i + 1]), (id) => vocabulary[id]) : undefined;
  }
  indexes.set(corpus, { mode: "morph", words, excluded, lists });
}
