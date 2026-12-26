import * as Comlink from "comlink";
import {
  buildView,
  fullRange,
  latestYears,
  lookupWord,
  speakerTotals,
  wordShifts,
  yearWindows,
  type Range,
  type Report,
  type YearsReport,
} from "../analysis";
import { indexedNouns } from "../analysis/nouns";
import { roomNouns } from "../analysis/report";
import {
  buildCorpus,
  extendCorpus,
  PARSER_SCHEMA,
  presentSpeakers,
  replaceCorpus,
  SOURCE_LABEL,
  supersedes,
  type Corpus,
} from "../parser";
import { analyze, getTokenizer, worthKeeping } from "./analyze";
import * as db from "./db";
import type { Origin, RoomMeta } from "./db";
import { readFiles } from "./readFiles";
import {
  ahead,
  basisOf,
  ensureCorpus,
  forget,
  gone,
  hold,
  matchesDisk,
  originOf,
  RoomGoneError,
  rooms,
  saveSelection,
  written,
} from "./rooms";
import type { Prepared, PrepareInput, ProgressFn, SpeakerSummary } from "./types";

/**
 * Everything expensive happens here: decoding, parsing, tokenising, every
 * aggregation, and the IndexedDB reads and writes.
 */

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

const api = {
  /**
   * Step one: read and parse, then hand back the participant list so the reader
   * can drop bots before any of the expensive analysis runs.
   */
  async prepare(input: PrepareInput, progress?: ProgressFn): Promise<Prepared> {
    const { results, files, warnings, roomName: titled } = await readFiles(input, progress);
    let roomName = titled;

    const packed = await db.packFiles(files.map(({ buffer }) => ({ buffer, format: input.format }))).catch(() => null);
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
      update = {
        added: extended.added,
        overlap: extended.overlap,
        knownSpeakers: base.speakers.length,
        replaced: reread?.replaced ?? 0,
      };
      if (reread !== null) {
        if (!reread.complete) origin = { ...origin, files: null };
      } else if (from.parser < PARSER_SCHEMA || !supersedes(base, results, extended.overlap)) {
        origin = {
          parser: from.parser,
          files: from.files === null || packed === null ? null : [...from.files, ...packed],
        };
      }
    }
    hold(input.roomId, corpus, origin, basis);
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
      if (corpus.roomId !== roomId && !ahead.has(corpus.roomId) && !(await matchesDisk(corpus)))
        throw new db.RoomChangedError();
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
        const meta = await db.saveRoom(
          corpus,
          originOf(corpus),
          excluded,
          worthKeeping(report),
          basisOf(corpus),
          wanted,
        );
        if (meta === null || !wanted()) throw new RoomGoneError();
        written(corpus, meta);
        settle();
        return { meta, report, warning: null };
      } catch (error) {
        if (error instanceof RoomGoneError || error instanceof db.RoomChangedError) throw error;
        if (!wanted()) throw new RoomGoneError();
        settle();
        if (target !== roomId) ahead.add(target);
        // Running out of quota must not lose the analysis the reader is looking at.
        if (import.meta.env.DEV) console.warn("save failed", error);
        return {
          meta: db.unsavedRoom(corpus, originOf(corpus), excluded),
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
  async openRoom(roomId: string, excluded: number[], progress?: ProgressFn): Promise<Report> {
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
  setRange(roomId: string, excluded: number[], range: Range | null, progress?: ProgressFn): Promise<Report> {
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
    const reportOf = (range: Range) => inTurn(async () => analyze(await ensureCorpus(roomId), excluded, range));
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
    if (
      current &&
      !whole &&
      latest?.[0] === before &&
      latest[1] === after &&
      reports.every((r) => worthKeeping(r) !== null)
    ) {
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
    forget(roomId);
  },

  async deleteRoom(roomId: string): Promise<void> {
    forget(roomId);
    await db.deleteRoom(roomId);
  },

  async deleteEverything(): Promise<void> {
    for (const { roomId } of await db.listRooms().catch(() => [])) forget(roomId);
    for (const roomId of rooms.keys()) forget(roomId);
    await db.clearAll();
  },
};

export type AnalyzeApi = typeof api;

Comlink.expose(api);
