import { expect, it } from "vitest";
import { buildCorpus, type Corpus, type RawMessage as Message } from "../src/parser";
import { buildReport, buildView, createTokenizer, fullRange } from "../src/analysis";
import { nounIndexOf, packNouns, restoreNouns, unreadTexts } from "../src/analysis/nouns";
import { roomNouns } from "../src/analysis/report";

const LINES = ["점심 먹으러 가자", "헬스장 갔다가 도서관", "시험 끝나고 영화 보자", "커피 마시자"];

function room(id: string): Corpus {
  const messages = Array.from({ length: 80 }, (_, i) => ({
    ts: new Date(2026, 0, 1 + i, 12).getTime(),
    speaker: i % 2 === 0 ? "가온" : "나린",
    kind: 0,
    text: LINES[i % LINES.length],
  })) as unknown as Message[];
  return buildCorpus([{ format: "android", roomName: id, savedAt: null, messages, skippedLines: 0 }], {
    roomId: id,
    roomName: id,
  });
}

it("answers a new range from the saved nouns, without the analyser", async () => {
  const tokenizer = await createTokenizer();
  const original = room("t");
  buildReport(original, { tokenizer });
  const packed = structuredClone(packNouns(original)!);

  const { from, to } = fullRange(original);
  const range = { from: from + (to - from) / 2, to };
  const expected = buildReport(original, { tokenizer, range });

  const reopened = room("t");
  restoreNouns(reopened, packed);
  let asked = 0;
  const watched = {
    mode: tokenizer.mode,
    lexicon: (w: string) => tokenizer.lexicon(w),
    learn: (w: readonly string[]) => tokenizer.learn(w),
    release: () => undefined,
    nouns(text: string) {
      asked++;
      return tokenizer.nouns(text);
    },
  };
  expect(buildReport(reopened, { tokenizer: watched, range })).toEqual(expected);
  expect(asked).toBe(0);
  expect(expected.words!.top.length).toBeGreaterThan(3);
  tokenizer.release();
});

it("gives the same report when the messages were read elsewhere first", async () => {
  const [tokenizer, elsewhere] = [await createTokenizer(), await createTokenizer()];
  const expected = buildReport(room("t"), { tokenizer });

  const corpus = room("t");
  const view = buildView(corpus, fullRange(corpus));
  const index = roomNouns(corpus, tokenizer, new Set());
  elsewhere.learn(index.words);
  const unread = unreadTexts(view, index);
  expect(unread.size).toBe(LINES.length);
  for (const [text, at] of unread) for (const i of at) index.lists[i] = elsewhere.nouns(text);

  expect(unreadTexts(view, index).size).toBe(0);
  expect(buildReport(corpus, { tokenizer })).toEqual(expected);
  tokenizer.release();
  elsewhere.release();
});

it("reads a message again when a word it conjugates is no longer taught", () => {
  const texts = ["물리 숙제", "앰프에 물린다", "벌에 물렸다", "점심 먹자", "처어어언재 등장"];
  const messages = texts.map((text, i) => ({ ts: i, speaker: "가온", kind: 0, text })) as unknown as Message[];
  const corpus = buildCorpus([{ format: "android", roomName: "t", savedAt: null, messages, skippedLines: 0 }], { roomId: "t", roomName: "t" });
  const index = nounIndexOf(corpus, "morph", () => ["물리", "천재"]);
  index.lists = texts.map(() => []);
  nounIndexOf(corpus, "morph", () => [], "1");
  expect(index.lists.map((list) => list === undefined)).toEqual([true, true, true, false, true]);
});
