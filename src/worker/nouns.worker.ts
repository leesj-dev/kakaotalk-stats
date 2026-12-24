import * as Comlink from "comlink";
import { createTokenizer, type Tokenizer } from "../analysis/tokenize";

/** One analyser of the pool in `nounPool.ts`. */
let tokenizer: Tokenizer | null = null;

const api = {
  async start(words: string[]): Promise<void> {
    tokenizer = await createTokenizer();
    // A pool that disagrees with the main analyser would mix two readings of one room.
    if (tokenizer.mode !== "morph") throw new Error("analyser unavailable");
    tokenizer.learn(words);
  },
  nouns(texts: string[]): Array<readonly string[]> {
    return texts.map((text) => tokenizer!.nouns(text));
  },
};

export type NounsApi = typeof api;

Comlink.expose(api);
