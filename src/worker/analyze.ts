import {
  buildReport,
  buildRoster,
  buildView,
  createTokenizer,
  fullRange,
  type Range,
  type Report,
  type Tokenizer,
} from "../analysis";
import { hasNouns, unreadTexts } from "../analysis/nouns";
import { groundwork, roomNouns, STAGE_BUZZ, STAGE_WORDS, type Groundwork } from "../analysis/report";
import type { Corpus } from "../parser";
import { openNounPool } from "./nounPool";
import type { ProgressFn } from "./types";

let tokenizerPromise: Promise<Tokenizer> | null = null;

export function getTokenizer(): Promise<Tokenizer> {
  tokenizerPromise ??= createTokenizer().then((tokenizer) => {
    // The rule-based stand-in serves this once; the real one may load next time.
    if (tokenizer.mode !== "morph") tokenizerPromise = null;
    return tokenizer;
  });
  return tokenizerPromise;
}

export async function analyze(
  corpus: Corpus,
  excluded: number[],
  range: Range | undefined,
  progress?: ProgressFn,
): Promise<Report> {
  const tokenizer = await getTokenizer();
  const roster = buildRoster(corpus, excluded);
  const morph = tokenizer.mode === "morph";
  let wordsRead = false;
  let ready: Groundwork | undefined;
  if (morph) {
    progress?.({ stage: STAGE_BUZZ, done: 0, total: 1 });
    const view = buildView(corpus, range ?? fullRange(corpus), roster.excluded);
    // Start models during dictionary discovery only for enough distinct texts.
    // Existing indexes need dictionary invalidation before we know the gaps.
    const fresh = hasNouns(corpus) ? undefined : unreadTexts(view);
    let pool = fresh ? openNounPool(fresh.size) : null;
    try {
      const index = roomNouns(corpus, tokenizer, roster.excluded);
      const unread = fresh ?? unreadTexts(view, index);
      if (!fresh) pool = openNounPool(unread.size);
      const reading = pool?.read(
        [...unread.keys()],
        index.words,
        (text, nouns) => {
          for (const i of unread.get(text)!) index.lists[i] = nouns;
        },
        (done, total) => {
          wordsRead = true;
          progress?.({ stage: STAGE_WORDS, done, total });
        },
      );
      // This core has nothing to do meanwhile but hand out the next batch.
      if (reading !== undefined) ready = await finishBetweenMessages(groundwork(corpus, { range, roster, tokenizer }));
      await reading;
    } finally {
      pool?.close();
    }
  }
  return buildReport(
    corpus,
    {
      range,
      roster,
      tokenizer,
      onProgress: (stage, done, total) => {
        // The slow half of these two stages already ran above. Naming them again
        // would look like the analysis had gone back a step.
        if (morph && stage === STAGE_BUZZ) {
          if (wordsRead) progress?.({ stage: "결과 정리하는 중", done: 0, total: 1 });
          return;
        }
        if (wordsRead && stage === STAGE_WORDS) return;
        progress?.({ stage, done, total });
      },
    },
    ready,
  );
}

async function finishBetweenMessages<T>(steps: Generator<void, T>): Promise<T> {
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve));
    const step = steps.next();
    if (step.done === true) return step.value;
  }
}

/** An analysis made without the morphological analyser is shown but not kept. */
export const worthKeeping = (report: Report) => (report.words?.mode === "morph" ? report : null);
