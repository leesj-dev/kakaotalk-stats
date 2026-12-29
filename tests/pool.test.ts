import { expect, it, vi } from "vitest";
import { analyze } from "../src/worker/analyze";
import * as pool from "../src/worker/nounPool";
import { corpusOf } from "./helpers";

it("sizes the cold pool by distinct texts, then skips cached messages", async () => {
  const corpus = corpusOf(
    Array.from({ length: 2_100 }, (_, i) => ({
      ts: Date.UTC(2025, 0, 1) + i * 60_000,
      speaker: "가온",
      text: i % 2 ? "점심 먹으러 가자" : "커피 마시자",
    })),
  );
  const open = vi.spyOn(pool, "openNounPool").mockReturnValue(null);
  try {
    await analyze(corpus, [], undefined);
    expect(open.mock.calls).toEqual([[2]]);
    await analyze(corpus, [], undefined);
    expect(open.mock.calls).toEqual([[2], [0]]);
  } finally {
    open.mockRestore();
  }
});
