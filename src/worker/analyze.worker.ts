import * as Comlink from "comlink";
import {
  buildCorpus,
  decodeBuffer,
  detectFormat,
  parseWithFormat,
  roomNameFromFilename,
  SOURCE_LABEL,
  UnknownFormatError,
  type Corpus,
  type ParseResult,
  type SourceFormat,
} from "../parser";
import {
  buildReport,
  buildRoster,
  createTokenizer,
  fullRange,
  speakerTotals,
  type Range,
  type Report,
  type Tokenizer,
} from "../analysis";
import * as db from "./db";
import type { RoomMeta } from "./db";

/**
 * Everything expensive happens here: decoding, parsing, tokenising, every
 * aggregation, and the IndexedDB reads and writes.
 *
 * v1 did all of it inside a React click handler on the main thread, so a 19 MB
 * export froze the tab — including the loading spinner it had just shown.
 */

export interface ProgressUpdate {
  stage: string;
  done: number;
  total: number;
}

export type ProgressFn = (update: ProgressUpdate) => void;

export interface PrepareInput {
  /** One room. Split exports are several files. */
  files: Array<{ name: string; buffer: ArrayBuffer }>;
  roomId: string;
  /** Only set when detection came back unsure and the reader picked. */
  format?: SourceFormat;
}

export interface SpeakerSummary {
  index: number;
  name: string;
  messages: number;
  /** Heuristic hint only — the reader decides. */
  looksLikeBot: boolean;
}

export interface Prepared {
  roomId: string;
  roomName: string;
  format: SourceFormat;
  formatLabel: string;
  totalMessages: number;
  firstTs: number;
  lastTs: number;
  speakers: SpeakerSummary[];
  warning: string | null;
}

const rooms = new Map<string, Corpus>();
let tokenizerPromise: Promise<Tokenizer> | null = null;

function getTokenizer(properNouns: readonly string[]): Promise<Tokenizer> {
  tokenizerPromise ??= createTokenizer({ properNouns });
  return tokenizerPromise;
}

/**
 * A weak signal that a participant is an automated account. Never acted on
 * automatically — it only pre-ticks a box the reader can override, because
 * "뉴스봇" is a guess and "김봇진" is a person.
 */
const BOT_HINT = /(봇|bot|알림|공지|notice|안내|시스템|system|채널|channel)/i;

function summarise(corpus: Corpus): SpeakerSummary[] {
  const totals = speakerTotals(corpus);
  return corpus.speakers
    .map((name, index) => ({
      index,
      name,
      messages: totals[index],
      looksLikeBot: BOT_HINT.test(name),
    }))
    .sort((a, b) => b.messages - a.messages);
}

async function analyze(
  roomId: string,
  excluded: number[],
  range: Range | undefined,
  progress?: ProgressFn,
): Promise<Report> {
  const corpus = rooms.get(roomId);
  if (corpus === undefined) throw new Error(`알 수 없는 채팅방입니다: ${roomId}`);

  const tokenizer = await getTokenizer(corpus.speakers);
  return buildReport(corpus, {
    range,
    roster: buildRoster(corpus, excluded),
    tokenizer,
    onProgress: (stage, done, total) => progress?.({ stage, done, total }),
  });
}

async function ensureCorpus(roomId: string, progress?: ProgressFn): Promise<Corpus> {
  const cached = rooms.get(roomId);
  if (cached !== undefined) return cached;

  progress?.({ stage: "저장된 대화 불러오는 중", done: 0, total: 1 });
  const corpus = await db.loadCorpus(roomId);
  if (corpus === null) throw new Error("저장된 대화를 찾지 못했습니다.");
  rooms.set(roomId, corpus);
  return corpus;
}

const api = {
  /**
   * Step one: read and parse, then hand back the participant list so the reader
   * can drop bots before any of the expensive analysis runs.
   */
  async prepare(input: PrepareInput, progress?: ProgressFn): Promise<Prepared> {
    const results: ParseResult[] = [];
    let roomName: string | null = null;
    let warning: string | null = null;

    for (let i = 0; i < input.files.length; i++) {
      const file = input.files[i];
      progress?.({ stage: "파일 읽는 중", done: i, total: input.files.length });

      const { text, encoding } = decodeBuffer(file.buffer);
      if (encoding === "euc-kr") {
        warning = "오래된 인코딩(EUC-KR) 파일로 읽었습니다. 글자가 깨져 보이면 알려주세요.";
      }

      let format = input.format;
      if (format === undefined) {
        const detected = detectFormat(text);
        if (detected === null) throw new UnknownFormatError();
        format = detected.format;
        if (detected.confidence < 0.4) {
          warning = "파일 형식을 확신하지 못했습니다. 결과가 이상하면 형식을 직접 골라주세요.";
        }
      }

      progress?.({ stage: "대화 나누는 중", done: i, total: input.files.length });
      const result = parseWithFormat(text, format);
      if (result.messages.length === 0) throw new UnknownFormatError();
      if (roomName === null && result.roomName !== null) roomName = result.roomName;
      results.push(result);
    }

    if (roomName === null || roomName === "") {
      roomName = roomNameFromFilename(input.files[0]?.name ?? "");
    }

    const corpus = buildCorpus(results, {
      roomId: input.roomId,
      roomName: roomName || "이름 없는 채팅방",
    });
    rooms.set(input.roomId, corpus);
    const range = fullRange(corpus);

    return {
      roomId: input.roomId,
      // Empty when the export carried no title — the picker leaves the field
      // blank so the placeholder invites a name instead of one to delete.
      roomName,
      format: corpus.format,
      formatLabel: SOURCE_LABEL[corpus.format],
      totalMessages: corpus.n,
      firstTs: range.from,
      lastTs: range.to,
      speakers: summarise(corpus),
      warning,
    };
  },

  /** Step two: analyse with the reader's speaker selection and cache the result. */
  async run(
    roomId: string,
    excluded: number[],
    roomName: string | null,
    progress?: ProgressFn,
  ): Promise<{ meta: RoomMeta; report: Report; warning: string | null }> {
    const corpus = await ensureCorpus(roomId, progress);
    // The English export names itself after the date it was saved, so the
    // reader gets to supply a title before anything is written down.
    if (roomName !== null && roomName.trim() !== "") corpus.roomName = roomName.trim();
    const report = await analyze(roomId, excluded, undefined, progress);

    let warning: string | null = null;
    let meta: RoomMeta;
    try {
      progress?.({ stage: "브라우저에 저장하는 중", done: 1, total: 1 });
      meta = await db.saveCorpus(corpus, excluded);
      await db.saveReport(report);
    } catch (error) {
      // Running out of quota must not lose the analysis the reader is looking at.
      warning = "브라우저 저장 공간이 부족해 이번 분석은 저장하지 않았습니다.";
      meta = {
        roomId: corpus.roomId,
        roomName: corpus.roomName,
        format: corpus.format,
        messages: corpus.n,
        speakers: corpus.speakers,
        firstTs: corpus.n === 0 ? 0 : corpus.ts[0],
        lastTs: corpus.n === 0 ? 0 : corpus.ts[corpus.n - 1],
        savedAt: Date.now(),
        excluded,
        bytes: 0,
      };
      if (import.meta.env.DEV) console.warn("save failed", error);
    }

    return { meta, report, warning };
  },

  /**
   * Reopen a saved room. Serves the cached analysis when there is one — the
   * corpus is only decompressed if the reader later narrows the range.
   */
  async openRoom(
    roomId: string,
    excluded: number[],
    progress?: ProgressFn,
  ): Promise<Report> {
    const cached = await db.loadReport(roomId, excluded);
    if (cached !== null) return cached;

    await ensureCorpus(roomId, progress);
    const report = await analyze(roomId, excluded, undefined, progress);
    await db.saveReport(report).catch(() => undefined);
    return report;
  },

  /** Re-run over a narrower date range. Never cached — the reader is steering. */
  async setRange(
    roomId: string,
    excluded: number[],
    range: Range | null,
    progress?: ProgressFn,
  ): Promise<Report> {
    await ensureCorpus(roomId, progress);
    return analyze(roomId, excluded, range ?? undefined, progress);
  },

  /** Change which speakers count, then re-analyse and re-cache. */
  async setExcluded(
    roomId: string,
    excluded: number[],
    progress?: ProgressFn,
  ): Promise<Report> {
    const corpus = await ensureCorpus(roomId, progress);
    const report = await analyze(roomId, excluded, undefined, progress);
    await db.saveCorpus(corpus, excluded).catch(() => undefined);
    await db.saveReport(report).catch(() => undefined);
    return report;
  },

  async speakersOf(roomId: string): Promise<SpeakerSummary[]> {
    return summarise(await ensureCorpus(roomId));
  },

  listRooms(): Promise<RoomMeta[]> {
    return db.listRooms();
  },

  async deleteRoom(roomId: string): Promise<void> {
    rooms.delete(roomId);
    await db.deleteRoom(roomId);
  },

  async deleteEverything(): Promise<void> {
    rooms.clear();
    await db.clearAll();
  },
};

export type AnalyzeApi = typeof api;

Comlink.expose(api);
