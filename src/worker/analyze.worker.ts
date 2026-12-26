import * as Comlink from "comlink";
import {
  buildCorpus,
  decodeBuffer,
  detectFormat,
  extendCorpus,
  isZip,
  PARSER_SCHEMA,
  presentSpeakers,
  parseWithFormat,
  reparse,
  replaceCorpus,
  roomNameFromFilename,
  SOURCE_LABEL,
  supersedes,
  unzipTexts,
  UnknownFormatError,
  type Corpus,
  type ParseResult,
  type SourceFormat,
} from "../parser";
import {
  buildReport,
  buildRoster,
  buildView,
  createTokenizer,
  fullRange,
  latestYears,
  lookupWord,
  wordShifts,
  yearWindows,
  speakerTotals,
  type Range,
  type Report,
  type Tokenizer,
  type YearsReport,
} from "../analysis";
import { hasNouns, indexedNouns, unreadTexts } from "../analysis/nouns";
import { groundwork, roomNouns, STAGE_BUZZ, STAGE_WORDS, type Groundwork } from "../analysis/report";
import * as db from "./db";
import { openNounPool } from "./nounPool";
import type { Origin, RoomMeta } from "./db";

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
  /** The saved room these files are added to, instead of becoming one of their own. */
  into?: string;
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
  /** Set when the files are being added to a saved room. */
  update: {
    added: number;
    overlap: number;
    knownSpeakers: number;
    /** messages an older parser had read, which the files were read again in place of */
    replaced: number;
  } | null;
}

/**
 * Keyed by room, except that a room with files being added to it waits under
 * the id of that upload until the reader confirms. Its corpus carries the real id.
 */
const rooms = new Map<string, Corpus>();

/** What each corpus above was made from. */
const origins = new WeakMap<Corpus, Origin>();
const originOf = (corpus: Corpus): Origin => origins.get(corpus) ?? { parser: PARSER_SCHEMA, files: null };

let tokenizerPromise: Promise<Tokenizer> | null = null;

/** Rooms deleted while something was still being worked out for them. */
const deleted = new Set<string>();
const gone = (roomId: string) => deleted.has(roomId);

/** The writing each corpus was read from or added to; null while it is only here. */
const bases = new WeakMap<Corpus, db.Revision>();
const basisOf = (corpus: Corpus) => bases.get(corpus) ?? null;

class RoomGoneError extends Error {
  constructor() {
    super("저장된 대화를 찾지 못했습니다.");
  }
}

/** Rooms with more messages here than on disk, whose stored analysis is out of date. */
const ahead = new Set<string>();

/**
 * One analysis at a time. The tokenizer is shared and is taught each room's own
 * words, so two analyses taking turns at every `await` would read one room with
 * the other's dictionary, and the result is kept.
 */
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(task: () => Promise<T>): Promise<T> {
  const turn = queue.then(task);
  queue = turn.catch(() => undefined);
  return turn;
}

function getTokenizer(): Promise<Tokenizer> {
  tokenizerPromise ??= createTokenizer().then((tokenizer) => {
    // The rule-based stand-in serves this once; the real one may load next time.
    if (tokenizer.mode !== "morph") tokenizerPromise = null;
    return tokenizer;
  });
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
  const present = presentSpeakers(corpus);
  return corpus.speakers
    .map((name, index) => ({
      index,
      name,
      messages: totals[index],
      looksLikeBot: BOT_HINT.test(name),
    }))
    .filter((s) => present.has(s.index))
    .sort((a, b) => b.messages - a.messages);
}

async function analyze(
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
    // A room read before has few holes left, if any; that is only known afterwards.
    let pool = hasNouns(corpus) ? null : openNounPool(view.idx.length);
    try {
      const index = roomNouns(corpus, tokenizer, roster.excluded);
      const unread = unreadTexts(view, index);
      pool ??= openNounPool(unread.size);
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
  return buildReport(corpus, {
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
  }, ready);
}

async function finishBetweenMessages<T>(steps: Generator<void, T>): Promise<T> {
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve));
    const step = steps.next();
    if (step.done === true) return step.value;
  }
}

/** An analysis made without the morphological analyser is shown but not kept. */
const worthKeeping = (report: Report) => (report.words?.mode === "morph" ? report : null);

/** Under way, so that a room asked for twice is not read, or read again, twice. */
const loading = new Map<string, Promise<Corpus>>();

async function ensureCorpus(roomId: string, progress?: ProgressFn): Promise<Corpus> {
  const cached = rooms.get(roomId);
  if (cached !== undefined) {
    if (await isCurrent(roomId, cached)) return cached;
    // Another tab wrote or deleted it. What is on disk is what the reader has.
    if (rooms.get(roomId) === cached) rooms.delete(roomId);
  }
  let load = loading.get(roomId);
  if (load === undefined) {
    load = loadRoom(roomId, progress).finally(() => loading.delete(roomId));
    loading.set(roomId, load);
  }
  return load;
}

async function isCurrent(roomId: string, corpus: Corpus): Promise<boolean> {
  // Files not confirmed yet, or a room the browser would not store, are only here.
  return corpus.roomId !== roomId || ahead.has(roomId) || matchesDisk(corpus);
}

async function matchesDisk(corpus: Corpus): Promise<boolean> {
  const basis = basisOf(corpus);
  if (basis === null) return true;
  return db.revisionOf(corpus.roomId).then((revision) => revision === basis, () => true);
}

async function loadRoom(roomId: string, progress?: ProgressFn): Promise<Corpus> {
  progress?.({ stage: "저장된 대화 불러오는 중", done: 0, total: 1 });
  const loaded = await db.loadCorpus(roomId);
  if (loaded === null || gone(roomId)) throw new RoomGoneError();
  let { corpus, origin, revision } = loaded;

  if (origin.parser < PARSER_SCHEMA && origin.files !== null) {
    progress?.({ stage: "대화 다시 읽는 중", done: 0, total: 1 });
    const files = origin.files;
    // A file that can no longer be read leaves the room as it was.
    const fresh = await db.unpackFiles(files).then((unpacked) => reparse(loaded.corpus, unpacked)).catch(() => null);
    if (fresh !== null) {
      corpus = fresh;
      origin = { parser: PARSER_SCHEMA, files };
      // Written before anything is worked out from it: nouns are saved by
      // message index, and must not end up beside the old messages.
      try {
        const meta = await db.saveRoom(corpus, origin, loaded.excluded, null, revision, () => !gone(roomId));
        revision = meta?.revision ?? revision;
      } catch (error) {
        // Another tab read it again first, so that is the one to use.
        if (error instanceof db.RoomChangedError) return loadRoom(roomId, progress);
        ahead.add(roomId);
      }
      if (gone(roomId)) throw new RoomGoneError();
    }
  }

  origins.set(corpus, origin);
  bases.set(corpus, revision);
  rooms.set(roomId, corpus);
  return corpus;
}

/** Write only the selection, unless the messages themselves were never stored. */
async function saveSelection(corpus: Corpus, excluded: number[], report: Report | null): Promise<boolean> {
  const { roomId } = corpus;
  if (gone(roomId)) return false;
  const basis = basisOf(corpus);
  if (basis !== null && !ahead.has(roomId)) {
    await db.saveSelection(roomId, excluded, report, basis);
    await db.saveNouns(corpus, basis).catch(() => undefined);
    return true;
  }
  const meta = await db.saveRoom(corpus, originOf(corpus), excluded, report, basis, () => !gone(roomId));
  if (meta === null) return false;
  bases.set(corpus, meta.revision ?? null);
  ahead.delete(roomId);
  return true;
}

const api = {
  /**
   * Step one: read and parse, then hand back the participant list so the reader
   * can drop bots before any of the expensive analysis runs.
   */
  async prepare(input: PrepareInput, progress?: ProgressFn): Promise<Prepared> {
    const results: ParseResult[] = [];
    let roomName: string | null = null;
    const warnings = new Set<string>();

    const files: Array<PrepareInput["files"][number] & { zipped: boolean }> = [];
    for (const file of input.files) {
      if (isZip(file.buffer)) files.push(...(await unzipTexts(file.buffer)).map((entry) => ({ ...entry, zipped: true })));
      else files.push({ ...file, zipped: false });
    }
    if (files.length === 0) throw new Error("zip 파일 안에 대화 파일이 없습니다.");
    const read: typeof files = [];
    const skipped: string[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      progress?.({ stage: "파일 읽는 중", done: i, total: files.length });

      const { text, encoding } = decodeBuffer(file.buffer);
      const detected = input.format === undefined ? detectFormat(text) : { format: input.format, confidence: 1 };
      progress?.({ stage: "대화 나누는 중", done: i, total: files.length });
      const result = detected === null ? null : parseWithFormat(text, detected.format);
      if (detected === null || result === null || result.messages.length === 0) {
        // The reader picked this file, but not what else a zip happens to hold.
        if (!file.zipped) throw new UnknownFormatError(files.length > 1 ? file.name : undefined);
        skipped.push(file.name);
        continue;
      }
      if (encoding === "euc-kr") {
        warnings.add("오래된 인코딩(EUC-KR) 파일로 읽었습니다. 글자가 깨져 보이면 카카오톡에서 대화를 다시 내보내세요.");
      }
      if (detected.confidence < 0.4) {
        warnings.add("파일 형식을 확신하지 못했습니다. 결과가 이상하면 카카오톡에서 대화를 다시 내보내세요.");
      }
      if (roomName === null && result.roomName !== null) roomName = result.roomName;
      results.push(result);
      read.push(file);
    }
    if (results.length === 0) throw new UnknownFormatError();
    if (skipped.length > 0) {
      const names = skipped.slice(0, 3).join(", ") + (skipped.length > 3 ? ` 외 ${skipped.length - 3}개` : "");
      warnings.add(`zip 안에서 대화로 읽을 수 없는 파일은 건너뛰었습니다: ${names}`);
    }

    if (roomName === null || roomName === "") {
      roomName = roomNameFromFilename(input.files[0]?.name ?? "");
    }

    const packed = await db.packFiles(read.map(({ buffer }) => ({ buffer, format: input.format }))).catch(() => null);
    let corpus: Corpus;
    let origin: Origin = { parser: PARSER_SCHEMA, files: packed };
    let update: Prepared["update"] = null;
    let basis: db.Revision = null;
    if (input.into === undefined) {
      corpus = buildCorpus(results, {
        roomId: input.roomId,
        roomName: roomName || "이름 없는 채팅방",
      });
    } else {
      const base = await ensureCorpus(input.into, progress);
      const from = originOf(base);
      basis = basisOf(base);
      const reread = from.parser < PARSER_SCHEMA ? replaceCorpus(base, results) : null;
      const extended = reread ?? extendCorpus(base, results);
      corpus = extended.corpus;
      roomName = base.roomName;
      update = { added: extended.added, overlap: extended.overlap, knownSpeakers: base.speakers.length, replaced: reread?.replaced ?? 0 };
      if (reread !== null) {
        if (!reread.complete) origin = { ...origin, files: null };
      } else if (from.parser < PARSER_SCHEMA || !supersedes(base, results, extended.overlap)) {
        origin = { parser: from.parser, files: from.files === null || packed === null ? null : [...from.files, ...packed] };
      }
    }
    origins.set(corpus, origin);
    bases.set(corpus, basis);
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
      warning: warnings.size === 0 ? null : [...warnings].join(" "),
      update,
    };
  },

  /** Step two: analyse with the reader's speaker selection and cache the result. */
  run(
    roomId: string,
    excluded: number[],
    roomName: string | null,
    progress?: ProgressFn,
  ): Promise<{ meta: RoomMeta; report: Report; warning: string | null }> {
    return inTurn(async () => {
      const corpus = await ensureCorpus(roomId, progress);
      // Asked again when saving, but by then the whole analysis has been waited for.
      if (corpus.roomId !== roomId && !ahead.has(corpus.roomId) && !(await matchesDisk(corpus))) throw new db.RoomChangedError();
      // The English export names itself after the date it was saved, so the
      // reader gets to supply a title before anything is written down.
      if (roomName !== null && roomName.trim() !== "") corpus.roomName = roomName.trim();
      const report = await analyze(corpus, excluded, undefined, progress);

      const target = corpus.roomId;
      const wanted = () => !gone(target) && !gone(roomId);
      const settle = () => {
        if (target !== roomId) rooms.delete(roomId);
        rooms.set(target, corpus);
      };

      try {
        progress?.({ stage: "브라우저에 저장하는 중", done: 1, total: 1 });
        const meta = await db.saveRoom(corpus, originOf(corpus), excluded, worthKeeping(report), basisOf(corpus), wanted);
        if (meta === null || !wanted()) throw new RoomGoneError();
        bases.set(corpus, meta.revision ?? null);
        settle();
        ahead.delete(target);
        return { meta, report, warning: null };
      } catch (error) {
        if (error instanceof RoomGoneError || error instanceof db.RoomChangedError) throw error;
        if (!wanted()) throw new RoomGoneError();
        settle();
        if (target !== roomId) ahead.add(target);
        // Running out of quota must not lose the analysis the reader is looking at.
        if (import.meta.env.DEV) console.warn("save failed", error);
        return {
          meta: { ...db.metaOf(corpus, originOf(corpus), excluded), unsaved: true },
          report,
          warning:
            target === roomId
              ? "브라우저에 저장하지 못했습니다. 이 대화방은 창을 닫으면 사라집니다."
              : "브라우저에 저장하지 못했습니다. 추가한 대화는 창을 닫으면 사라집니다.",
        };
      }
    });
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
    const cached = ahead.has(roomId) ? null : await db.loadReport(roomId, excluded).catch(() => null);
    if (cached !== null) return cached;

    return inTurn(async () => {
      const corpus = await ensureCorpus(roomId, progress);
      const report = await analyze(corpus, excluded, undefined, progress);
      if (worthKeeping(report) !== null && !ahead.has(roomId)) {
        await db.saveReport(report, basisOf(corpus)).catch(() => undefined);
        await db.saveNouns(corpus, basisOf(corpus)).catch(() => undefined);
      }
      return report;
    });
  },

  /** Re-run over a narrower date range. Never cached — the reader is steering. */
  setRange(
    roomId: string,
    excluded: number[],
    range: Range | null,
    progress?: ProgressFn,
  ): Promise<Report> {
    return inTurn(async () => {
      return analyze(await ensureCorpus(roomId, progress), excluded, range ?? undefined, progress);
    });
  },

  /**
   * Change which speakers count, then re-analyse and re-cache. `range` is the
   * one on screen, worked out as well when it is not the whole history.
   */
  setExcluded(
    roomId: string,
    excluded: number[],
    range: Range | null,
    progress?: ProgressFn,
  ): Promise<{ whole: Report; shown: Report; saved: boolean }> {
    return inTurn(async () => {
      const corpus = await ensureCorpus(roomId, progress);
      const whole = await analyze(corpus, excluded, undefined, progress);
      const shown = range === null ? whole : await analyze(corpus, excluded, range, progress);
      const saved = await saveSelection(corpus, excluded, worthKeeping(whole)).catch(() => false);
      return { whole, shown, saved };
    });
  },

  /**
   * Two calendar years side by side, over the whole history whatever range is
   * showing. The latest pair is kept with the room. Each step takes its own turn,
   * because this also runs ahead of time and must not hold up what the reader asks for.
   */
  async years(roomId: string, excluded: number[], before: number, after: number, whole: boolean): Promise<YearsReport> {
    const kept = whole || ahead.has(roomId) ? null : await db.loadYears(roomId, excluded).catch(() => null);
    if (kept !== null && kept.years[0] === before && kept.years[1] === after) return kept;

    const read = await inTurn(() => ensureCorpus(roomId));
    const windows = yearWindows(fullRange(read), before, after, whole);
    const reportOf = (range: Range) =>
      inTurn(async () => analyze(await ensureCorpus(roomId), excluded, range));
    const reports = [await reportOf(windows.before), await reportOf(windows.after)];
    const words = await inTurn(async () => {
      const corpus = await ensureCorpus(roomId);
      const skip = new Set(excluded);
      const tokenizer = await getTokenizer();
      return wordShifts(
        buildView(corpus, windows.before, skip),
        buildView(corpus, windows.after, skip),
        indexedNouns(roomNouns(corpus, tokenizer, skip), tokenizer),
      );
    });

    const data: YearsReport = { years: [before, after], windows, before: reports[0], after: reports[1], ...words };
    const latest = latestYears(reports[0].fullRange);
    // Files may have been added to the room between two of the turns above.
    const current = rooms.get(roomId) === read && !ahead.has(roomId);
    if (current && !whole && latest?.[0] === before && latest[1] === after && reports.every((r) => worthKeeping(r) !== null)) {
      await db.saveYears(roomId, excluded, data, basisOf(read)).catch(() => undefined);
    }
    return data;
  },

  /** Who used one word, over the range the report is showing. */
  async lookup(roomId: string, excluded: number[], range: Range, query: string) {
    return lookupWord(buildView(await ensureCorpus(roomId), range, new Set(excluded)), query);
  },

  async speakersOf(roomId: string): Promise<SpeakerSummary[]> {
    return summarise(await ensureCorpus(roomId));
  },

  listRooms(): Promise<RoomMeta[]> {
    return db.listRooms();
  },

  /** A file read and then not wanted, even if its analysis is already under way. */
  discard(roomId: string): void {
    deleted.add(roomId);
    rooms.delete(roomId);
  },

  async deleteRoom(roomId: string): Promise<void> {
    deleted.add(roomId);
    rooms.delete(roomId);
    await db.deleteRoom(roomId);
  },

  async deleteEverything(): Promise<void> {
    for (const { roomId } of await db.listRooms().catch(() => [])) deleted.add(roomId);
    for (const roomId of rooms.keys()) deleted.add(roomId);
    rooms.clear();
    await db.clearAll();
  },
};

export type AnalyzeApi = typeof api;

Comlink.expose(api);
