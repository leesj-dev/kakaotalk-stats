import { isMedia, type Corpus, type SourceFormat } from "../parser";
import { analyzeBuzz, type BuzzReport } from "./buzz";
import { analyzeChronicle, type ChronicleEvent } from "./chronicle";
import { analyzeClusters, type WordCluster } from "./clusters";
import { analyzeExpressions, EXPRESSIONS, type ExpressionId, type ExpressionReport } from "./expressions";
import { analyzeInfluence, type InfluenceReport } from "./influence";
import { tallyMedia, type MediaTally } from "./media";
import { analyzeMoments, type MomentReport } from "./moments";
import { analyzeNetwork, type NetworkReport } from "./network";
import { analyzeReplies, collectReplies, type ReplyReport } from "./reply";
import { findSessions, sessionRoles, type SessionRoles, type Sessions } from "./sessions";
import { analyzeStyle, awardTitles, titleFloor, type AwardedTitle, type SpeakerTraits } from "./style";
import { analyzeTime, type TimeReport } from "./time";
import { indexedNouns, nounIndexOf, type NounIndex } from "./nouns";
import { findRoomWords } from "./roomWords";
import type { Tokenizer } from "./tokenize";
import { analyzeWords, type WordReport } from "./words";
import { buildRoster, buildView, fullRange, type Range, type Roster, type View } from "./view";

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
export const REPORT_SCHEMA = 15;

export const STAGE_BUZZ = "유행어 찾는 중";
export const STAGE_WORDS = "단어 분석";

export interface Report {
  schema: number;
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
  media: MediaTally;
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
  return [...corpus.speakers, ...[...current, ...past].map((w) => w.stem), ...findRoomWords(view, tokenizer)].filter((w) => !/[ㄱ-ㆎ]/.test(w));
}

/** What the analyser knows of this room, its own words looked for on first use. */
export function roomNouns(corpus: Corpus, tokenizer: Tokenizer, excluded: ReadonlySet<number>): NounIndex {
  const key = [...excluded].sort((a, b) => a - b).join();
  return nounIndexOf(corpus, tokenizer.mode, () => wordsOf(corpus, tokenizer, excluded), key);
}

export interface Groundwork {
  view: View;
  media: MediaTally;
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
  const media = tallyMedia(corpus, range, S, roster.excluded);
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
 *
 * v1 re-derived every chart's data from the raw nested store inside the render
 * body of the chart component, with no memoisation and a module-level `let` as
 * an ad-hoc cache that never invalidated between uploads.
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
  let nouns: ReturnType<typeof indexedNouns> | null = null;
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

  const traits = analyzeStyle(view, S, roles, replies, laughRate, vocabulary);
  const titles = [
    ...trendsetter(buzz),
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
    schema: REPORT_SCHEMA,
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

/** Whoever was first with the most of the room's new words, when that is one person. */
function trendsetter(buzz: BuzzReport | null): AwardedTitle[] {
  const firsts = new Map<number, number>();
  for (const { people } of [...(buzz?.current ?? []), ...(buzz?.past ?? [])]) {
    firsts.set(people[0].speaker, (firsts.get(people[0].speaker) ?? 0) + 1);
  }
  const [best, next] = [...firsts].sort((a, b) => b[1] - a[1]);
  if (best === undefined || best[1] < 2 || best[1] === next?.[1]) return [];
  return [
    {
      id: "trendsetter",
      label: "유행 선도자",
      caption: "처음 쓴 유행어",
      speaker: best[0],
      value: `${best[1]}개`,
    },
  ];
}

/**
 * Titles for what people did day by day. Each needs a clear winner: a shared
 * first place, or a first place earned by doing something twice, is no title.
 */
function habitTitles(
  traits: SpeakerTraits[],
  activeDays: number,
  moments: MomentReport,
  expressions: ExpressionReport,
): AwardedTitle[] {
  const floor = titleFloor(traits.reduce((n, t) => n + t.messages, 0));
  const pool = traits.filter((t) => t.messages >= floor).map((t) => t.speaker);
  if (pool.length < 2) return [];

  const out: AwardedTitle[] = [];
  const award = (id: string, label: string, caption: string, score: (s: number) => number, format: (v: number) => string, least: number) => {
    const [best, next] = [...pool].sort((a, b) => score(b) - score(a));
    if (score(best) < least || score(best) === score(next)) return;
    out.push({ id, label, caption, speaker: best, value: format(score(best)) });
  };
  const times = (v: number) => `${v.toLocaleString("ko-KR")}번`;
  const days = (v: number) => `${v.toLocaleString("ko-KR")}일`;
  const S = traits.length;
  /** How often, not how many times, or the most talkative person takes them all. */
  const express = (id: ExpressionId, label: string) => {
    const e = EXPRESSIONS.findIndex((x) => x.id === id);
    const uses = (s: number) => expressions.counts[e * S + s];
    const rate = (s: number) => (uses(s) < 5 ? 0 : uses(s) / expressions.texts[s]);
    award(id, label, `${EXPRESSIONS[e].label} 표현`, rate, (v) => `${(v * 100).toFixed(1)}%`, Number.EPSILON);
  };

  if (activeDays >= 7) {
    award("regular", "개근상", "대화한 날", (s) => moments.attendance[s].days, days, 5);
    award("headliner", "하루의 주인공", "가장 많이 말한 날", (s) => moments.dayTops[s], days, 3);
    award("greeter", "아침 당번", "하루를 처음 연 날", (s) => moments.dayFirsts[s], days, 3);
    award("nightwatch", "새벽지기", "2시 넘어서도 말한 날", (s) => moments.lateNights[s], days, 3);
  }
  award("icebreaker", "침묵 해결사", "하루 넘는 침묵을 깬 횟수", (s) => moments.icebreaks[s], times, 3);
  award("echo", "따라쟁이", "앞사람 말을 따라 한 횟수", (s) => moments.echoes.joined[s], times, 3);
  express("thanks", "감사왕");
  express("sorry", "사과왕");
  express("praise", "칭찬왕");
  express("surprise", "리액션 부자");
  express("tears", "눈물왕");
  express("love", "애정 표현가");
  award("caller", "전화왕", "먼저 건 통화", (s) => moments.calls.placed[s], times, 3);
  return out;
}
