import { tally } from "./stats";
import { WORD_ENDINGS } from "./stopwords.ko";

/** `럭키비키잖아` → `럭키비키`, trying the longest ending first. */
function stems(word: string): string[] {
  const out: string[] = [];
  for (const ending of WORD_ENDINGS) {
    if (word.length - ending.length >= 2 && word.endsWith(ending)) {
      out.push(word.slice(0, -ending.length));
    }
  }
  return out;
}

/**
 * Map every written form to the stem it inflects from.
 *
 * No dictionary knows these words, so the chat itself is the evidence: an
 * ending comes off only when what remains also stands alone somewhere, or takes
 * at least two different endings (킹받네, 킹받는다).
 */
export function buildStems(forms: Map<string, number>): (word: string) => string {
  const endingsSeen = new Map<string, number>();
  const candidates = new Map<string, string[]>();
  for (const form of forms.keys()) {
    const found = stems(form);
    if (found.length === 0) continue;
    candidates.set(form, found);
    for (const stem of found) tally(endingsSeen, stem);
  }

  const memo = new Map<string, string>();
  const resolve = (word: string): string => {
    const known = memo.get(word);
    if (known !== undefined) return known;
    let out = word;
    for (const stem of candidates.get(word) ?? []) {
      if ((forms.get(stem) ?? 0) >= 2 || (endingsSeen.get(stem) ?? 0) >= 2) {
        out = resolve(stem);
        break;
      }
    }
    memo.set(word, out);
    return out;
  };
  return resolve;
}

/** The plain stem when people do say it plain, else its commonest inflection. */
export function spelling(stem: string, forms: Map<string, number>): string {
  const [top, n] = [...forms].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0];
  return (forms.get(stem) ?? 0) * 3 >= n ? stem : top;
}
