import { expect, it } from "vitest";
import { buildReport, buildView, createTokenizer, fullRange } from "../src/analysis";
import { distinctTexts, nounIndexOf, packNouns, restoreNouns, unreadTexts } from "../src/analysis/nouns";
import { roomNouns } from "../src/analysis/report";
import { ALL_CLASSES, NOUNS, plainWord, PREDICATES } from "../src/analysis/wordClass";
import type { Corpus } from "../src/parser";
import { corpusOf } from "./helpers";

const LINES = ["점심 먹으러 가자", "헬스장 갔다가 도서관", "시험 끝나고 영화 보자", "커피 마시자"];

function room(): Corpus {
  return corpusOf(
    Array.from({ length: 80 }, (_, i) => ({
      ts: new Date(2026, 0, 1 + i, 12).getTime(),
      speaker: i % 2 === 0 ? "가온" : "나린",
      text: LINES[i % LINES.length],
    })),
  );
}

it("answers a new range from the saved nouns, without the analyser", async () => {
  const tokenizer = await createTokenizer();
  const original = room();
  buildReport(original, { tokenizer });
  const packed = structuredClone(packNouns(original)!);

  const { from, to } = fullRange(original);
  const range = { from: from + (to - from) / 2, to };
  const expected = buildReport(original, { tokenizer, range });

  const reopened = room();
  restoreNouns(reopened, packed);
  let asked = 0;
  const watched = {
    mode: tokenizer.mode,
    lexicon: (w: string) => tokenizer.lexicon(w),
    learn: (w: readonly string[]) => tokenizer.learn(w),
    release: () => undefined,
    nouns: (text: string) => tokenizer.nouns(text),
    words(text: string) {
      asked++;
      return tokenizer.words(text);
    },
  };
  expect(buildReport(reopened, { tokenizer: watched, range })).toEqual(expected);
  expect(asked).toBe(0);
  expect(expected.words!.top.length).toBeGreaterThan(3);
  tokenizer.release();
});

it("gives the same report when the messages were read elsewhere first", async () => {
  const [tokenizer, elsewhere] = [await createTokenizer(), await createTokenizer()];
  const expected = buildReport(room(), { tokenizer });

  const corpus = room();
  const view = buildView(corpus, fullRange(corpus));
  const index = roomNouns(corpus, tokenizer, new Set());
  elsewhere.learn(index.words);
  const unread = unreadTexts(view, index);
  expect(unread.size).toBe(LINES.length);
  for (const [text, at] of unread) for (const i of at) index.lists[i] = elsewhere.words(text);

  expect(unreadTexts(view, index).size).toBe(0);
  expect(buildReport(corpus, { tokenizer })).toEqual(expected);
  tokenizer.release();
  elsewhere.release();
});

it("ranks the word classes the reader asks for", async () => {
  const tokenizer = await createTokenizer();
  const corpus = corpusOf(
    Array.from({ length: 10 }, (_, i) => ({ ts: i, speaker: "가온", text: "😀 상당히 좋은 것 같음." })),
  );
  const { words } = buildReport(corpus, { tokenizer });
  const ranked = (classes: number) => words!.rankings[classes - 1].top.map((w) => w.word);

  expect(ranked(NOUNS)).toEqual([]);
  expect(words!.top.map((w) => w.word)).toEqual(["상당히"]);
  expect(ranked(PREDICATES)).toEqual(["같음", "좋은"]);
  expect(ranked(ALL_CLASSES)).toEqual(["같음", "상당히", "좋은"]);
  expect(tokenizer.nouns("상당히 좋은 것 같음")).toEqual([]);
  tokenizer.release();
});

it("counts a verb as it was typed, whatever its ending", async () => {
  const tokenizer = await createTokenizer();
  const said = (text: string) => tokenizer.words(text).map(plainWord);

  expect(said("😀 좋아용~ 진짜 좋아아아!")).toEqual(["좋아용", "좋아아아"]);
  expect(said("먹었어용ㅋㅋ")).toEqual(["먹었어용"]);
  tokenizer.release();
});

it("reads a message again when a word it conjugates is no longer taught", () => {
  const texts = ["물리 숙제", "앰프에 물린다", "벌에 물렸다", "점심 먹자", "처어어언재 등장"];
  const corpus = corpusOf(texts.map((text, i) => ({ ts: i, speaker: "가온", text })));
  const index = nounIndexOf(corpus, "morph", () => ["물리", "천재"]);
  index.lists = texts.map(() => []);
  nounIndexOf(corpus, "morph", () => [], "1");
  expect(index.lists.map((list) => list === undefined)).toEqual([true, true, true, false, true]);
});

it("counts distinct cold texts and packs known empty lists separately from gaps", () => {
  const corpus = room();
  const view = buildView(corpus, fullRange(corpus));
  expect(distinctTexts(view, 100)).toBe(4);
  expect(distinctTexts(view, 2)).toBe(2);
  const index = nounIndexOf(corpus, "morph", () => []);
  expect(unreadTexts(view, index).size).toBe(4);
  index.lists[0] = ["a", "b", "a"];
  index.lists[2] = [];
  index.lists[3] = ["b"];
  const packed = packNouns(corpus)!;
  expect([...packed.offsets.subarray(0, 5)]).toEqual([0, 3, 3, 3, 4]);
  expect([...packed.ids]).toEqual([0, 1, 0, 1]);
  expect([...packed.known.subarray(0, 4)]).toEqual([1, 0, 1, 1]);
});
