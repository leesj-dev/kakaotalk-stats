import * as Comlink from "comlink";
import type { NounsApi } from "./nouns.worker";

/** Below this, starting the workers costs more than it saves. */
const WORTH_IT = 2_000;
const BATCH = 400;
/** Each analyser holds its own copy of the model, some 60 MB. */
const MAX_WORKERS = 8;

/**
 * Read many messages at once, on as many cores as the device has to spare.
 *
 * Each distinct text is handed to `store` once. Returns early on any failure:
 * whatever was not stored is read by the caller's own analyser later.
 */
export async function readNouns(
  texts: string[],
  words: string[],
  store: (text: string, nouns: readonly string[]) => void,
  onProgress: (done: number, total: number) => void,
): Promise<void> {
  const cores = Math.min(MAX_WORKERS, (navigator.hardwareConcurrency || 2) - 1);
  if (texts.length < WORTH_IT || cores < 2 || typeof Worker === "undefined") return;

  const workers: Worker[] = [];
  let next = 0;
  let done = 0;
  onProgress(0, texts.length);
  try {
    // A worker that dies never answers, so its error has to end the wait.
    await new Promise<void>((resolve, reject) => {
      const work = async (worker: Worker) => {
        const remote = Comlink.wrap<NounsApi>(worker);
        await remote.start(words);
        while (next < texts.length) {
          const batch = texts.slice(next, (next += BATCH));
          const found = await remote.nouns(batch);
          batch.forEach((text, k) => store(text, found[k]));
          done += batch.length;
          onProgress(done, texts.length);
        }
      };
      for (let c = 0; c < cores; c++) {
        const worker = new Worker(new URL("./nouns.worker.ts", import.meta.url), { type: "module" });
        worker.onerror = (event) => {
          event.preventDefault(); // handled here; the page need not hear of it
          reject(new Error("noun worker failed"));
        };
        workers.push(worker);
      }
      Promise.all(workers.map(work)).then(() => resolve(), reject);
    });
  } catch (error) {
    if (import.meta.env.DEV) console.warn("reading on one core", error);
  } finally {
    for (const worker of workers) worker.terminate();
  }
}
