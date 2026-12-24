import { isMedia, messageText, type Corpus } from "../parser";
import { buildPeriods, periodOf, type Periods } from "./buzz";
import type { View } from "./view";

/** One person's use of a word, with the message it first appeared in. */
export interface WordPerson {
  speaker: number;
  count: number;
  ts: number;
  text: string;
}

/** Everything the word card draws, for a buzzword or for a word looked up by hand. */
export interface WordUse {
  word: string;
  /** messages that used it, over the whole range */
  total: number;
  /** messages per period, aligned with `Periods.keys`; empty when the range has no periods */
  uses: number[];
  /** in the order they picked it up */
  people: WordPerson[];
}

const EXCERPT = 60;

/** The part of a message around the word, on one line. */
export function excerpt(text: string, word: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= EXCERPT) return line;
  const at = Math.max(0, line.toLowerCase().indexOf(word.toLowerCase()));
  const from = Math.max(0, Math.min(at - 20, line.length - EXCERPT));
  return `${from > 0 ? "…" : ""}${line.slice(from, from + EXCERPT)}${from + EXCERPT < line.length ? "…" : ""}`;
}

export function peopleOf(
  corpus: Corpus,
  users: Map<number, { count: number; at: number }>,
  word: string,
): WordPerson[] {
  return [...users]
    .sort((a, b) => a[1].at - b[1].at)
    .map(([speaker, { count, at }]) => ({
      speaker,
      count,
      ts: corpus.ts[at],
      text: excerpt(messageText(corpus, at), word),
    }));
}

const closeUp = (text: string) => text.replace(/\s+/g, "").toLowerCase();

/**
 * Who used a word, and when. Spacing is ignored on both sides, so `폼미쳤다`
 * also finds `폼 미쳤다`. A message counts once however often it repeats the word.
 */
export function lookupWord(view: View, query: string): { use: WordUse; periods: Periods | null } {
  const { idx, corpus } = view;
  const word = query.trim().replace(/\s+/g, " ");
  const needle = closeUp(word);
  const periods = buildPeriods(view);
  const uses = new Array<number>(periods?.keys.length ?? 0).fill(0);
  const users = new Map<number, { count: number; at: number }>();
  let total = 0;

  if (needle !== "") {
    for (let k = 0; k < idx.length; k++) {
      const i = idx[k];
      if (isMedia(corpus.kind[i]) || !closeUp(messageText(corpus, i)).includes(needle)) continue;
      total++;
      const speaker = corpus.speaker[i];
      const user = users.get(speaker);
      if (user === undefined) users.set(speaker, { count: 1, at: i });
      else user.count++;
      if (periods !== null) {
        const step = periods.unit === "week" ? 7 : 1;
        uses[(periodOf(periods.unit, corpus.ts[i]) - periods.keys[0]) / step]++;
      }
    }
  }
  return { use: { word, total, uses, people: peopleOf(corpus, users, word) }, periods };
}
