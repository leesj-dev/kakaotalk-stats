import { isMedia, type Corpus, type SourceFormat } from "../parser";
import { analyzeBuzz, type BuzzReport } from "./buzz";
import { analyzeChronicle, type ChronicleEvent } from "./chronicle";
import { analyzeClusters, type WordCluster } from "./clusters";
import { analyzeExpressions, type ExpressionReport } from "./expressions";
import { analyzeInfluence, type InfluenceReport } from "./influence";
import { analyzeMedia, type MediaReport } from "./media";
import { analyzeMoments, type MomentReport } from "./moments";
import { analyzeNetwork, type NetworkReport } from "./network";
import { indexedNouns, nounIndexOf, type NounIndex } from "./nouns";
import { analyzeReplies, collectReplies, type ReplyReport } from "./replies";
import { findRoomWords } from "./roomWords";
import { findSessions, sessionRoles, type SessionRoles, type Sessions } from "./sessions";
import { analyzeTime, type TimeReport } from "./time";
import { awardTitles, habitTitles, trendsetterTitle, type AwardedTitle } from "./titles";
import type { NounReader, Tokenizer } from "./tokenize";
import { analyzeTraits, type SpeakerTraits } from "./traits";
import { buildRoster, buildView, fullRange, type Range, type Roster, type View } from "./view";
import { analyzeWords, type WordReport } from "./words";

export interface Overview {
  messages: number;
  characters: number;
  speakers: number;
  spanDays: number;
  activeDays: number;
  perActiveDay: number;
  sessions: number;
  meanSessionLength: number;
  meanSessionDurationMs: number;
  firstTs: number;
  lastTs: number;
}

/**
 * Bumped whenever the shape or the meaning of anything in `Report` changes.
 * A cached report from an older build is discarded rather than rendered.
 */
export const REPORT_SCHEMA = 3;

export const STAGE_BUZZ = "유행어 찾는 중";
export const STAGE_WORDS = "단어 분석";

export interface Report {
  roomId: string;
  roomName: string;
  format: SourceFormat;
  speakers: string[];
  /** speaker order for display: most talkative first, fixed for the session */
  order: number[];
  /** speaker → palette slot 0–7, or −1 for "그 외" */
  slot: number[];
  /** speakers the reader left out — bots, notice accounts */
  excluded: number[];
  range: Range;
  fullRange: Range;
  overview: Overview;
  media: MediaReport;
  time: TimeReport;
  replies: ReplyReport;
  network: NetworkReport;
  sessions: SessionRoles;
  moments: MomentReport;
  expressions: ExpressionReport;
  traits: SpeakerTraits[];
  titles: AwardedTitle[];
  words: WordReport | null;
  buzz: BuzzReport | null;
  chronicle: ChronicleEvent[];
  /** words that turn up together */
  clusters: WordCluster[];
  influence: InfluenceReport | null;
  skippedLines: number;
}

export interface BuildReportOptions {
  range?: Range;
  roster?: Roster;
  tokenizer?: Tokenizer | null;
  onProgress?: (stage: string, done: number, total: number) => void;
}

/**
 * New words the analyser has to be told about, looked for over the room's whole
 * history. Tying this to the visible range would teach it a different
 * dictionary at every step of the range slider.
 */
function wordsOf(corpus: Corpus, tokenizer: Tokenizer, excluded: ReadonlySet<number>): string[] {
  tokenizer.learn([]); // the previous room's words are not this one's
  const view = buildView(corpus, fullRange(corpus), excluded);
  const { current, past } = analyzeBuzz(view, tokenizer);
  return [...corpus.speakers, ...[...current, ...past].map((w) => w.stem), ...findRoomWords(view, tokenizer)].filter(
    (w) => !/[ㄱ-ㆎ]/.test(w),
  );
}

/** What the analyser knows of this room, its own words looked for on first use. */
export function roomNouns(corpus: Corpus, tokenizer: Tokenizer, excluded: ReadonlySet<number>): NounIndex {
  const key = [...excluded].sort((a, b) => a - b).join();
  return nounIndexOf(corpus, tokenizer.mode, () => wordsOf(corpus, tokenizer, excluded), key);
}

export interface Groundwork {
  view: View;
  media: MediaReport;
  time: TimeReport;
  sessions: Sessions;
  roles: SessionRoles;
  replies: ReplyReport;
  network: NetworkReport;
  moments: MomentReport;
  expressions: ExpressionReport;
  influence: InfluenceReport | null;
}

/**
 * Everything in a report that does not wait for the nouns, a step at a time, so
 * that the worker can get on with it while other cores read the messages.
 */
export function* groundwork(corpus: Corpus, opts: BuildReportOptions = {}): Generator<void, Groundwork> {
  const roster = opts.roster ?? buildRoster(corpus);
  const range = opts.range ?? fullRange(corpus);
  const S = corpus.speakers.length;
  const progress = opts.onProgress;

  progress?.("메시지 추리는 중", 0, 1);
  const view = buildView(corpus, range, roster.excluded);
  const media = analyzeMedia(corpus, range, S, roster.excluded);
  yield;

  progress?.("시간대 계산", 0, 1);
  const time = analyzeTime(view, S);
  yield;

  progress?.("대화 흐름 나누는 중", 0, 1);
  const sessions = findSessions(view);
  const roles = sessionRoles(view, sessions, S);
  yield;

  progress?.("답장 속도 재는 중", 0, 1);
  const events = collectReplies(view);
  const replies = analyzeReplies(view, events, S);
  const network = analyzeNetwork(events, S);
  yield;

  progress?.("기록 찾는 중", 0, 1);
  const moments = analyzeMoments(view, sessions, S);
  yield;
  const expressions = analyzeExpressions(view, S);
  yield;

  let influence: InfluenceReport | null = null;
  if (opts.tokenizer != null) {
    progress?.(STAGE_BUZZ, 0, 1);
    opts.tokenizer.learn(roomNouns(corpus, opts.tokenizer, roster.excluded).words);
    influence = analyzeInfluence(view, S, opts.tokenizer);
  }
  return { view, media, time, sessions, roles, replies, network, moments, expressions, influence };
}

function finish<T>(steps: Generator<void, T>): T {
  for (;;) {
    const step = steps.next();
    if (step.done === true) return step.value;
  }
}

/**
 * One pass over the corpus per concern, all sharing a single filtered view and
 * a single set of reply events.
 */
export function buildReport(corpus: Corpus, opts: BuildReportOptions = {}, ready?: Groundwork): Report {
  const roster = opts.roster ?? buildRoster(corpus);
  const range = opts.range ?? fullRange(corpus);
  const S = corpus.speakers.length;
  const progress = opts.onProgress;
  const { view, media, time, sessions, roles, replies, network, moments, expressions, influence } =
    ready ?? finish(groundwork(corpus, { ...opts, roster, range }));

  let words: WordReport | null = null;
  let buzz: BuzzReport | null = null;
  let clusters: WordCluster[] = [];
  let nouns: NounReader | null = null;
  if (opts.tokenizer != null) {
    progress?.(STAGE_BUZZ, 0, 1);
    const tokenizer = opts.tokenizer;
    const index = roomNouns(corpus, tokenizer, roster.excluded);
    tokenizer.learn(index.words);
    buzz = analyzeBuzz(view, tokenizer);
    nouns = indexedNouns(index, tokenizer);
    words = analyzeWords(view, nouns, S, (done, total) => progress?.(STAGE_WORDS, done, total));
    clusters = analyzeClusters(view, sessions, nouns);
  }

  const chronicle = analyzeChronicle(view, { time, buzz }, roster.excluded, nouns);

  const laughRate = words?.laughter.map((l) => l.rate) ?? new Array<number>(S).fill(0);
  const vocabulary = words?.vocabulary ?? new Float64Array(S).fill(Number.NaN);

  const traits = analyzeTraits(view, S, roles, replies, laughRate, vocabulary);
  const titles = [
    ...trendsetterTitle(buzz),
    ...awardTitles(traits, view.idx.length),
    ...habitTitles(traits, time.activeDays, moments, expressions),
  ];

  let characters = 0;
  for (let k = 0; k < view.idx.length; k++) {
    const i = view.idx[k];
    // `사진` and `삭제된 메시지입니다.` were written by the app.
    if (isMedia(corpus.kind[i])) continue;
    characters += corpus.textOff[i + 1] - corpus.textOff[i];
  }

  const overview: Overview = {
    messages: view.idx.length,
    characters,
    speakers: roster.order.filter((s) => traits[s].messages > 0).length,
    spanDays: time.spanDays,
    activeDays: time.activeDays,
    perActiveDay: time.activeDays === 0 ? 0 : view.idx.length / time.activeDays,
    sessions: roles.sessions,
    meanSessionLength: roles.meanLength,
    meanSessionDurationMs: roles.meanDurationMs,
    firstTs: view.idx.length === 0 ? range.from : corpus.ts[view.idx[0]],
    lastTs: view.idx.length === 0 ? range.to : corpus.ts[view.idx[view.idx.length - 1]],
  };

  return {
    roomId: corpus.roomId,
    roomName: corpus.roomName,
    format: corpus.format,
    speakers: corpus.speakers,
    order: roster.order,
    slot: [...roster.slot],
    excluded: [...roster.excluded].sort((a, b) => a - b),
    range,
    fullRange: fullRange(corpus),
    overview,
    media,
    time,
    replies,
    network,
    sessions: roles,
    moments,
    expressions,
    traits,
    titles,
    words,
    buzz,
    chronicle,
    clusters,
    influence,
    skippedLines: corpus.skippedLines,
  };
}
