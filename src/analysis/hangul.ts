/** Hangul syllables are laid out by initial consonant, then vowel, then final consonant. */
const FIRST = 0xac00;
export const SYLLABLES = 11172;
/** Final consonants, none being the first: also the syllables sharing an initial and a vowel. */
export const FINALS = 28;
const PER_INITIAL = 588;

/** Where a syllable is in that order; −1 for anything else. */
export function syllableIndex(char: string): number {
  const at = char.charCodeAt(0) - FIRST;
  return at < 0 || at >= SYLLABLES ? -1 : at;
}

export const syllableAt = (index: number): string => String.fromCharCode(FIRST + index);

export const finalOf = (syllable: string): number => {
  const at = syllableIndex(syllable);
  return at < 0 ? -1 : at % FINALS;
};

export const vowelOf = (syllable: string): number => Math.floor((syllableIndex(syllable) % PER_INITIAL) / FINALS);

/** The first and the last syllable starting with the same consonant. */
export function sameInitial(index: number): [string, string] {
  const first = Math.floor(index / PER_INITIAL) * PER_INITIAL;
  return [syllableAt(first), syllableAt(first + PER_INITIAL - 1)];
}
