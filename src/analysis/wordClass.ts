/**
 * The word classes a ranking can count. A word other than a noun carries its
 * class as a mark in front, so that a message's words stay one list of strings.
 */
export const NOUNS = 1;
export const ADVERBS = 2;
/** 동사 and 형용사, in their dictionary form: 같음 counts as 같다. */
export const PREDICATES = 4;

/** Any sum of the three but none. */
export type WordClasses = number;
export const ALL_CLASSES: WordClasses = NOUNS | ADVERBS | PREDICATES;
export const DEFAULT_CLASSES: WordClasses = NOUNS | ADVERBS;

const ADVERB = "\u0001";
const PREDICATE = "\u0002";

export const asAdverb = (word: string) => ADVERB + word;
export const asPredicate = (stem: string) => `${PREDICATE}${stem}다`;

export const classOf = (word: string): WordClasses =>
  word.startsWith(ADVERB) ? ADVERBS : word.startsWith(PREDICATE) ? PREDICATES : NOUNS;

export const plainWord = (word: string) => (classOf(word) === NOUNS ? word : word.slice(1));

/** The list itself when it holds nothing else, which most do. */
export const onlyNouns = (words: readonly string[]) =>
  words.every((w) => classOf(w) === NOUNS) ? words : words.filter((w) => classOf(w) === NOUNS);
