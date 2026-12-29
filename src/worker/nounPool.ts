import * as Comlink from "comlink";
import type { NounsApi } from "./nouns.worker";

/** Different texts below which starting the workers costs more than it saves. */
export const WORTH_IT = 2_000;
/** Characters in a batch: the analyser's time goes by length, not by message. */
const BATCH = 6_000;

/** Each analyser holds its own copy of the model, some 60 MB. */
function workerCount(): number {
  // Whole gigabytes, 8 or more on a computer. Only Chromium says.
  const { deviceMemory: memory } = navigator as { deviceMemory?: number };
  const most = memory === undefined ? 8 : memory >= 8 ? 12 : memory >= 4 ? 4 : 2;
  return Math.min(most, (navigator.hardwareConcurrency || 2) - 1);
}

/** Batches a worker holds at a time, so that it never waits for the next one. */
const IN_HAND = 3;

interface NounPool {
  /**
   * Each distinct text is handed to `store` once. Returns early on any failure:
   * whatever was not stored is read by the caller's own analyser later.
   */
  read(
    texts: string[],
    words: string[],
    store: (text: string, nouns: readonly string[]) => void,
    onProgress: (done: number, total: number) => void,
  ): Promise<void>;
  close(): void;
}

/**
 * Analysers for reading many messages at once, on as many cores as the device
 * has to spare. They load their models from here on, while the caller is still
 * finding out what to teach them. Null when `texts` are too few to be worth it.
 */
export function openNounPool(texts: number): NounPool | null {
  const cores = workerCount();
  if (texts < WORTH_IT || cores < 2 || typeof Worker === "undefined") return null;

  const workers: Worker[] = [];
  const remotes: Array<{ remote: Comlink.Remote<NounsApi>; loaded: Promise<void> }> = [];
  const close = () => {
    ended = true;
    // Comlink holds on to a worker, ended or not, until its proxy is let go.
    for (const { remote } of remotes) remote[Comlink.releaseProxy]();
    for (const worker of workers) worker.terminate();
  };
  // A worker that dies never answers, so its error has to end the wait.
  let fail: (error: Error) => void;
  const failed = new Promise<never>((_, reject) => (fail = reject));
  let ended = false;
  failed.catch(() => undefined); // it may die before anyone is waiting
  try {
    for (let c = 0; c < cores; c++) {
      const worker = new Worker(new URL("./nouns.worker.ts", import.meta.url), { type: "module" });
      worker.addEventListener("error", (event) => {
        event.preventDefault(); // handled here; the page need not hear of it
        fail(new Error("noun worker failed"));
      });
      worker.addEventListener("messageerror", () => fail(new Error("noun worker sent something unreadable")));
      workers.push(worker);
      const remote = Comlink.wrap<NounsApi>(worker);
      const loaded = remote.load();
      loaded.catch(() => undefined);
      remotes.push({ remote, loaded });
    }
  } catch {
    close();
    return null;
  }

  return {
    close,
    async read(texts, words, store, onProgress) {
      if (texts.length < WORTH_IT) return;
      // A paste of 75,000 characters takes over a second: not one to leave for last.
      texts = [...texts.filter((text) => text.length > BATCH), ...texts.filter((text) => text.length <= BATCH)];
      let next = 0;
      let done = 0;
      let left = texts.reduce((sum, text) => sum + text.length, 0);
      const nextBatch = () => {
        // Smaller towards the end, so that no worker is left with a long one alone.
        const size = Math.min(BATCH, left / (cores * IN_HAND * 2));
        const from = next;
        let taken = 0;
        while (next < texts.length && (next === from || taken < size)) taken += texts[next++].length;
        left -= taken;
        return texts.slice(from, next);
      };
      onProgress(0, texts.length);
      const work = async ({ remote, loaded }: (typeof remotes)[number]) => {
        await loaded;
        await remote.learn(words);
        const batches = async () => {
          while (next < texts.length) {
            const batch = nextBatch();
            const found = await remote.nouns(batch);
            if (ended) return; // another one failed, and the caller has moved on
            batch.forEach((text, k) => store(text, found[k]));
            done += batch.length;
            onProgress(done, texts.length);
          }
        };
        await Promise.all(Array.from({ length: IN_HAND }, batches));
      };
      try {
        await Promise.race([failed, Promise.all(remotes.map(work))]);
      } catch (error) {
        if (import.meta.env.DEV) console.warn("reading on one core", error);
      }
    },
  };
}
