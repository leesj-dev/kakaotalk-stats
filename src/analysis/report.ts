import { Kind, NO_SPEAKER, isSystem, type Corpus, type SourceFormat } from "../parser";
import { analyzeNetwork, type NetworkReport } from "./network";
import { analyzeReplies, collectReplies, type ReplyReport } from "./reply";
import { findSessions, sessionRoles, type SessionRoles } from "./sessions";
import { analyzeStyle, awardTitles, type AwardedTitle, type SpeakerTraits } from "./style";
import { analyzeTime, type TimeReport } from "./time";
import type { Tokenizer } from "./tokenize";
import { analyzeWords, type WordReport } from "./words";
import { buildRoster, buildView, fullRange, type Range, type Roster } from "./view";

export interface MediaTally {
  /** kind → count across the range */
  total: Record<string, number>;
  /** kind → per-speaker counts */
  photo: Uint32Array;
  video: Uint32Array;
  emoticon: Uint32Array;
  voice: Uint32Array;
  file: Uint32Array;
  link: Uint32Array;
  deleted: Uint32Array;
  system: number;
}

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
export const REPORT_SCHEMA = 2;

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
  traits: SpeakerTraits[];
  titles: AwardedTitle[];
  words: WordReport | null;
  skippedLines: number;
}

export interface BuildReportOptions {
  range?: Range;
  roster?: Roster;
  tokenizer?: Tokenizer | null;
  onProgress?: (stage: string, done: number, total: number) => void;
}

/**
 * One pass over the corpus per concern, all sharing a single filtered view and
 * a single set of reply events.
 *
 * v1 re-derived every chart's data from the raw nested store inside the render
 * body of the chart component, with no memoisation and a module-level `let` as
 * an ad-hoc cache that never invalidated between uploads.
 */
export function buildReport(corpus: Corpus, opts: BuildReportOptions = {}): Report {
  const roster = opts.roster ?? buildRoster(corpus);
  const range = opts.range ?? fullRange(corpus);
  const S = corpus.speakers.length;
  const progress = opts.onProgress;

  progress?.("메시지 추리는 중", 0, 1);
  const view = buildView(corpus, range, roster.excluded);

  const media = tallyMedia(corpus, range, S, roster.excluded);

  progress?.("시간대 계산", 0, 1);
  const time = analyzeTime(view, S);

  progress?.("대화 흐름 나누는 중", 0, 1);
  const sessions = findSessions(view);
  const roles = sessionRoles(view, sessions, S);

  progress?.("답장 속도 재는 중", 0, 1);
  const events = collectReplies(view);
  const replies = analyzeReplies(view, events, S);
  const network = analyzeNetwork(events, S);

  let words: WordReport | null = null;
  if (opts.tokenizer != null) {
    words = analyzeWords(view, opts.tokenizer, S, (done, total) =>
      progress?.("단어 분석", done, total),
    );
  }

  const laughRate = words?.laughter.map((l) => l.rate) ?? new Array<number>(S).fill(0);
  const vocabulary = {
    distinct: words?.vocabulary ?? new Uint32Array(S),
    tokens: words?.tokenTotals ?? new Uint32Array(S),
  };

  const traits = analyzeStyle(view, S, roles, replies, laughRate, vocabulary);
  const titles = awardTitles(traits, view.idx.length);

  let characters = 0;
  for (let k = 0; k < view.idx.length; k++) {
    const i = view.idx[k];
    characters += corpus.textOff[i + 1] - corpus.textOff[i];
  }

  const overview: Overview = {
    messages: view.idx.length,
    characters,
    speakers: roster.order.filter((s) => roster.total[s] > 0).length,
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
    traits,
    titles,
    words,
    skippedLines: corpus.skippedLines,
  };
}

function tallyMedia(
  corpus: Corpus,
  range: Range,
  speakerCount: number,
  excluded: ReadonlySet<number>,
): MediaTally {
  const photo = new Uint32Array(speakerCount);
  const video = new Uint32Array(speakerCount);
  const emoticon = new Uint32Array(speakerCount);
  const voice = new Uint32Array(speakerCount);
  const file = new Uint32Array(speakerCount);
  const link = new Uint32Array(speakerCount);
  const deleted = new Uint32Array(speakerCount);
  const total: Record<string, number> = {
    photo: 0,
    video: 0,
    emoticon: 0,
    voice: 0,
    file: 0,
    link: 0,
    deleted: 0,
    map: 0,
    gift: 0,
  };
  let system = 0;

  for (let i = 0; i < corpus.n; i++) {
    const ts = corpus.ts[i];
    if (ts < range.from || ts > range.to) continue;
    const kind = corpus.kind[i];
    if (isSystem(kind)) {
      system++;
      continue;
    }
    // An English export strips the author from a deleted message entirely, so
    // the per-speaker tallies have to tolerate the sentinel — writing at
    // index 65535 of a typed array is a silent no-op, which would hide the bug.
    const s = corpus.speaker[i] === NO_SPEAKER ? -1 : corpus.speaker[i];
    if (s >= 0 && excluded.has(s)) continue;
    const bump = (into: Uint32Array) => {
      if (s >= 0) into[s]++;
    };
    switch (kind) {
      case Kind.Photo:
        bump(photo);
        total.photo++;
        break;
      case Kind.Video:
        bump(video);
        total.video++;
        break;
      case Kind.Emoticon:
        bump(emoticon);
        total.emoticon++;
        break;
      case Kind.Voice:
        bump(voice);
        total.voice++;
        break;
      case Kind.File:
        bump(file);
        total.file++;
        break;
      case Kind.Link:
        bump(link);
        total.link++;
        break;
      case Kind.Deleted:
        bump(deleted);
        total.deleted++;
        break;
      case Kind.Map:
        total.map++;
        break;
      case Kind.Gift:
        total.gift++;
        break;
      default:
        break;
    }
  }

  return { total, photo, video, emoticon, voice, file, link, deleted, system };
}
