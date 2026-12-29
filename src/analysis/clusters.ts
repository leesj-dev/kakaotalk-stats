import { Kind, messageText } from "../parser";
import type { Sessions } from "./sessions";
import { tally } from "./stats";
import type { NounReader } from "./tokenize";
import type { View } from "./view";
import { foldCounts } from "./wordCounts";
import { nameKeys } from "./wordIndex";

/**
 * Nouns that keep turning up together: what the room comes back to.
 *
 * The unit is a stretch of twenty messages inside one conversation. A message
 * is too short to hold two of them, and a whole evening mentions everything.
 */
export interface WordCluster {
  words: string[];
  /** stretches with at least two of the words */
  together: number;
}

const STRETCH = 20;
const VOCABULARY = 400;
const MIN_STRETCHES = 5;
const MIN_TOGETHER = 4;
/** A word in this share of all stretches goes with everything. */
const MAX_SPREAD = 0.2;
/** Normalised pointwise mutual information: 0 is chance, 1 is never apart. */
const MIN_NPMI = 0.35;
const MAX_WORDS = 6;
const SHOWN = 12;

/** One spelled inside the other is one word cut two ways. */
const sameWord = (a: string, b: string) => a.includes(b) || b.includes(a);

export function analyzeClusters(view: View, sessions: Sessions, tokenizer: NounReader): WordCluster[] {
  const { idx, corpus } = view;
  const raw = new Map<string, number>();
  const stretches: Array<Set<string>> = [];
  for (let c = 0; c < sessions.count; c++) {
    for (let from = sessions.start[c]; from < sessions.start[c + 1]; from += STRETCH) {
      const words = new Set<string>();
      const to = Math.min(from + STRETCH, sessions.start[c + 1]);
      for (let k = from; k < to; k++) {
        const i = idx[k];
        if (corpus.kind[i] !== Kind.Text) continue;
        for (const noun of tokenizer.nouns(messageText(corpus, i), i)) {
          if (noun.length < 2) continue;
          tally(raw, noun);
          words.add(noun.toLowerCase());
        }
      }
      if (words.size > 0) stretches.push(words);
    }
  }
  const D = stretches.length;
  if (D < MIN_STRETCHES * 4) return [];

  // People are named next to whatever they were doing; that is not a subject.
  const names = nameKeys(corpus.speakers);
  const spread = new Map<string, number>();
  for (const words of stretches) for (const w of words) tally(spread, w);
  const vocabulary = [...spread]
    .filter(([w, n]) => n >= MIN_STRETCHES && n <= D * MAX_SPREAD && !names.has(w))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, VOCABULARY);
  const V = vocabulary.length;
  const idOf = new Map(vocabulary.map(([w], id) => [w, id]));

  const pairs = new Uint32Array(V * V);
  const present = stretches.map((words) => [...words].flatMap((w) => idOf.get(w) ?? []).sort((a, b) => a - b));
  for (const ids of present) {
    for (let x = 0; x < ids.length; x++) for (let y = x + 1; y < ids.length; y++) pairs[ids[x] * V + ids[y]]++;
  }

  const edges: Array<{ a: number; b: number; score: number }> = [];
  const linked = new Set<number>();
  for (let a = 0; a < V; a++) {
    for (let b = a + 1; b < V; b++) {
      const n = pairs[a * V + b];
      if (n < MIN_TOGETHER) continue;
      if (sameWord(vocabulary[a][0], vocabulary[b][0])) continue;
      const npmi = n === D ? 1 : Math.log((n * D) / (vocabulary[a][1] * vocabulary[b][1])) / -Math.log(n / D);
      if (npmi < MIN_NPMI) continue;
      edges.push({ a, b, score: npmi * Math.log(1 + n) });
      linked.add(a * V + b);
    }
  }
  edges.sort((x, y) => y.score - x.score);

  // Join the strongest first, and only groups whose words mostly know each
  // other, or a chain of chance pairs would tie the whole vocabulary together.
  const groupOf = new Map<number, number[]>();
  for (const { a, b } of edges) {
    const [ga, gb] = [groupOf.get(a) ?? [a], groupOf.get(b) ?? [b]];
    if (ga === gb || ga.length + gb.length > MAX_WORDS) continue;
    if (ga.some((x) => gb.some((y) => sameWord(vocabulary[x][0], vocabulary[y][0])))) continue;
    let known = 0;
    for (const x of ga) for (const y of gb) if (linked.has(Math.min(x, y) * V + Math.max(x, y))) known++;
    if (known < ga.length * gb.length * 0.6) continue;
    const merged = [...ga, ...gb];
    for (const w of merged) groupOf.set(w, merged);
  }

  // Groups are disjoint and each id occurs once per stretch. Count a
  // stretch on the second distinct member, even if more members follow.
  const groups = [...new Set(groupOf.values())];
  if (!groups.length) return [];
  const membership = new Int32Array(V).fill(-1);
  groups.forEach((group, g) => {
    for (const id of group) membership[id] = g;
  });
  const totals = new Uint32Array(groups.length);
  const lastSeen = new Int32Array(groups.length).fill(-1);
  const counted = new Int32Array(groups.length).fill(-1);
  for (let s = 0; s < present.length; s++) {
    for (const id of present[s]) {
      const g = membership[id];
      if (g < 0 || counted[g] === s) continue;
      if (lastSeen[g] === s) {
        totals[g]++;
        counted[g] = s;
      }
      lastSeen[g] = s;
    }
  }

  const { display } = foldCounts(raw);
  return groups
    .map((group, g) => {
      const words = [...group].sort((a, b) => a - b).map((id) => display.get(vocabulary[id][0]) ?? vocabulary[id][0]);
      return { words, together: totals[g] };
    })
    .sort((a, b) => b.together * Math.sqrt(b.words.length) - a.together * Math.sqrt(a.words.length))
    .slice(0, SHOWN);
}
