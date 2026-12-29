import { expect, it, vi } from "vitest";
import { analyze } from "../src/worker/analyze";
import * as pool from "../src/worker/nounPool";
import { corpusOf } from "./helpers";

const room = (text: (i: number) => string) =>
  corpusOf(
    Array.from({ length: 2_100 }, (_, i) => ({
      ts: Date.UTC(2025, 0, 1) + i * 60_000,
      speaker: "가온",
      text: text(i),
    })),
  );

it("sizes the pool by distinct texts, cold and cached", async () => {
  const corpus = room((i) => (i % 2 ? "점심 먹으러 가자" : "커피 마시자"));
  const open = vi.spyOn(pool, "openNounPool").mockReturnValue(null);
  try {
    await analyze(corpus, [], undefined);
    expect(open.mock.calls).toEqual([[2], [2]]);
    await analyze(corpus, [], undefined);
    expect(open.mock.calls).toEqual([[2], [2], [0]]);
  } finally {
    open.mockRestore();
  }
});

it("asks for the models of a varied room before it is read through", async () => {
  const open = vi.spyOn(pool, "openNounPool").mockReturnValue(null);
  try {
    await analyze(
      room((i) => `${i}번 버스 타고 가자`),
      [],
      undefined,
    );
    expect(open.mock.calls[0]).toEqual([pool.WORTH_IT]);
  } finally {
    open.mockRestore();
  }
});
