import { messageText } from "../parser";
import { isClosed, isPredicate, plainEndings } from "./endings";
import type { Tokenizer } from "./tokenize";
import type { View } from "./view";
import { eachWord, standsAlone, wordIndexOf } from "./wordIndex";

/**
 * Words this room uses all the time that the analyser breaks up or misses.
 *
 * `buzz.ts` finds words that spiked, so a word said every day for years is
 * never found: 귀하, in one message out of ten, was read as the adjective
 * 귀하다 and counted zero times. The evidence here is grammar instead of
 * time. Something that takes 가, 를, 의 and 에게 is a noun whatever the
 * dictionary says. The same test joins compounds: 애플워치, 저장공간.
 *
 * Some words take 하다 instead: 쉰기방기하네, 적확하다, 극혐하는.
 */

const MIN_COUNT = 20;
const MIN_SPEAKERS = 2;
const MIN_PARTICLES = 3;
/** Of those, how many no verb ending looks like. */
const MIN_CERTAIN = 2;
/** This many leave no doubt, whatever the analyser made of the word. */
const BEYOND_DOUBT = 4;
const LIMIT = 500;

/** 은, 을 and 는 are also verb endings (좋은, 먹을, 하는), so they prove less. */
const CERTAIN_OPEN = ["가", "를", "의", "에게", "한테", "에서", "와", "랑"];
const CERTAIN_CLOSED = ["의", "에게", "한테", "에서", "과", "으로", "이랑"];
const LOOSE_OPEN = ["는", "도", "로", "에", "만"];
const LOOSE_CLOSED = ["이", "은", "을", "도", "에", "만"];
const ALL = [...new Set([...CERTAIN_OPEN, ...CERTAIN_CLOSED, ...LOOSE_OPEN, ...LOOSE_CLOSED])];

const HADA = [
  "하다",
  "하네",
  "하네요",
  "하군",
  "하군요",
  "하는",
  "하는군",
  "한",
  "하게",
  "하고",
  "하면",
  "하니",
  "하지",
  "하죠",
  "하노",
  "함",
  "해",
  "해요",
  "했다",
  "했네",
  "할",
  "합니다",
];
/** How many forms of 하다. Two could be 못한 and 못해; three is a pattern. */
const MIN_HADA = 3;
/** 그러하다, 이러하다, 어떠하다 point at things; 그러 is not a word. 구러 is 그러 said for fun. */
const POINTING = /^[그이저요고구어][러떠]$/;

interface Seen {
  count: number;
  speakers: Set<number>;
  /** particles, or forms of 하다 */
  particles: Map<string, number>;
}

export function findRoomWords(view: View, tokenizer: Tokenizer): string[] {
  const breaks = tokenizer.breaksNoun?.bind(tokenizer);
  if (breaks === undefined) return [];

  const { corpus } = view;
  const { own, start, words, vocabulary } = wordIndexOf(view);
  const forms = new Map<string, { count: number; speakers: Set<number> }>();
  const add = (word: string, speaker: number) => {
    const form = forms.get(word);
    if (form === undefined) forms.set(word, { count: 1, speakers: new Set([speaker]) });
    else {
      form.count++;
      form.speakers.add(speaker);
    }
  };
  const counts = (word: string) => word.length >= 2 && /^[가-힣]+$/.test(word);
  const counted = vocabulary.map(counts);
  for (let k = 0; k < own.length; k++) {
    const speaker = corpus.speaker[own[k]];
    const text = messageText(corpus, own[k]);
    const plain = plainEndings(text);
    if (plain === text) {
      for (let t = start[k]; t < start[k + 1]; t++) if (counted[words[t]]) add(vocabulary[words[t]], speaker);
    } else {
      eachWord(plain, (word) => {
        if (counts(word)) add(word, speaker);
      });
    }
  }

  const stems = new Map<string, Seen>();
  const roots = new Map<string, Seen>();
  const addTo = (to: Map<string, Seen>, stem: string, ending: string, count: number, speakers: Set<number>) => {
    let seen = to.get(stem);
    if (seen === undefined) to.set(stem, (seen = { count: 0, speakers: new Set(), particles: new Map() }));
    seen.count += count;
    seen.particles.set(ending, count);
    for (const s of speakers) seen.speakers.add(s);
  };
  for (const [form, { count, speakers }] of forms) {
    for (const ending of HADA) {
      if (form.length - ending.length >= 2 && form.endsWith(ending))
        addTo(roots, form.slice(0, -ending.length), ending, count, speakers);
    }
    for (const particle of ALL) {
      if (!form.endsWith(particle)) continue;
      const stem = form.slice(0, -particle.length);
      if (stem.length < 2) continue;
      const allowed = isClosed(stem) ? [CERTAIN_CLOSED, LOOSE_CLOSED] : [CERTAIN_OPEN, LOOSE_OPEN];
      if (!allowed.some((list) => list.includes(particle))) continue;
      addTo(stems, stem, particle, count, speakers);
    }
  }

  /** How often the room uses it, or 0 when that is too little to go on. */
  const usesOf = (word: string, seen: Seen): number => {
    const bare = forms.get(word);
    const count = seen.count + (bare?.count ?? 0);
    const people = new Set([...seen.speakers, ...(bare?.speakers ?? [])]).size;
    return count < MIN_COUNT || people < MIN_SPEAKERS || !standsAlone(word) || isPredicate(word) ? 0 : count;
  };
  const kindsOf = (seen: Seen) => [...seen.particles].filter(([, n]) => n >= 2).map(([p]) => p);

  const found = new Map<string, number>();
  for (const [word, seen] of roots) {
    if (POINTING.test(word)) continue;
    const count = usesOf(word, seen);
    if (count > 0 && kindsOf(seen).length >= MIN_HADA && breaks(word, "root")) found.set(word, count);
  }
  for (const [word, seen] of stems) {
    const count = usesOf(word, seen);
    if (count === 0) continue;
    const kinds = kindsOf(seen);
    const certain = isClosed(word) ? CERTAIN_CLOSED : CERTAIN_OPEN;
    const proofs = kinds.filter((p) => certain.includes(p)).length;
    if (kinds.length < MIN_PARTICLES) continue;
    // 철수이가, 까뿔이는: a name with the 이 that eases it into a particle.
    if (word.endsWith("이") && stems.has(word.slice(0, -1)) && isClosed(word.slice(0, -1))) continue;
    // Two dictionary nouns written as one need no proof that they are nouns.
    const enough = proofs >= MIN_CERTAIN || (proofs === 1 && kinds.length > MIN_PARTICLES);
    if (!enough && tokenizer.lexicon(word) !== "noun") continue;
    if (breaks(word, proofs >= BEYOND_DOUBT ? "certain" : "likely"))
      found.set(word, Math.max(count, found.get(word) ?? 0));
  }
  return [...found]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, LIMIT)
    .map(([word]) => word);
}
