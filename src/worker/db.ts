import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Report, YearsReport } from "../analysis";
import { REPORT_SCHEMA } from "../analysis";
import { NOUNS_SCHEMA, packNouns, restoreNouns, type PackedNouns } from "../analysis/nouns";
import { classify, NO_SPEAKER, PARSER_SCHEMA, presentSpeakers, type Corpus, type SourceFormat } from "../parser";

/**
 * Everything stays on the device. This is the only place anything is written,
 * and `clearAll()` is wired to a visible control so it can be taken back.
 */
export interface RoomMeta {
  roomId: string;
  roomName: string;
  format: SourceFormat;
  messages: number;
  speakers: string[];
  firstTs: number;
  lastTs: number;
  savedAt: number;
  bytes: number;
  /** speaker indices the reader left out of the analysis */
  excluded: number[];
  /** true when the browser would not store it; it is gone on reload */
  unsaved?: boolean;
  /** the parser that read it; absent in rooms saved before that was kept */
  parser?: number;
  /** its files are stored too, so a newer parser can read them again */
  rereadable?: boolean;
  /** new whenever its messages are written; absent in rooms saved before that was kept */
  revision?: string;
  /** read by an older parser and only the reader has the files; set when listed */
  outdated?: boolean;
}

/** One exported file as it was, gzipped. */
export interface PackedFile {
  gz: Uint8Array;
  /** only when the reader picked it over detection */
  format?: SourceFormat;
}

/** What a room was made from. */
export interface Origin {
  parser: number;
  /** null when some of its messages come from a file that was not kept */
  files: PackedFile[] | null;
}

/**
 * Which writing of a room's messages something was worked out from. Two tabs
 * each hold a room in memory, and the one that is behind must not write over
 * the other. Null for a room that was never written.
 */
export type Revision = string | null;
const revisionIn = (meta: RoomMeta): string => meta.revision ?? "";
const newRevision = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** The room was deleted, or given other messages, since this copy of it was read. */
export class RoomChangedError extends Error {
  constructor() {
    super("다른 탭에서 이 대화방을 바꾸거나 삭제했습니다. 파일을 다시 추가하세요.");
    this.name = "RoomChangedError";
  }
}

const outdated = (meta: RoomMeta) => (meta.parser ?? 0) < PARSER_SCHEMA && meta.rereadable !== true;

/** The corpus as stored: typed arrays clone natively, the text blob is gzipped. */
interface StoredCorpus {
  roomId: string;
  roomName: string;
  format: SourceFormat;
  speakers: string[];
  n: number;
  ts: Float64Array;
  speaker: Uint16Array;
  kind: Uint8Array;
  textOff: Uint32Array;
  textGz: Uint8Array | null;
  textRaw: string | null;
  skippedLines: number;
  /** absent in rooms saved before V3; `schema` because a new build may read words differently */
  nouns?: { schema: number; packed: PackedNouns };
  /** both absent in rooms saved before they were kept */
  parser?: number;
  files?: PackedFile[] | null;
}

/** A report is only as current as everything it was worked out from. */
const REPORT_VERSION = [PARSER_SCHEMA, NOUNS_SCHEMA, REPORT_SCHEMA].join(".");

function storedNouns(corpus: Corpus): StoredCorpus["nouns"] {
  const packed = packNouns(corpus);
  return packed === null ? undefined : { schema: NOUNS_SCHEMA, packed };
}

/**
 * The finished analysis, cached so reopening a room does not re-run the whole
 * pipeline. Tagged with the version and the speaker selection it was built from,
 * because either changing invalidates it.
 */
interface StoredReport {
  roomId: string;
  /** a bare number in rooms saved before it covered the parser and the nouns */
  schema: string | number;
  excluded: number[];
  report: Report;
  /** its two latest years compared; replaced along with the report it goes with */
  years?: YearsReport;
}

interface Schema extends DBSchema {
  rooms: { key: string; value: RoomMeta };
  corpora: { key: string; value: StoredCorpus };
  reports: { key: string; value: StoredReport };
}

const DB_NAME = "kakaotalk-stats";
const DB_VERSION = 2;

let dbPromise: Promise<IDBPDatabase<Schema>> | null = null;

function db(): Promise<IDBPDatabase<Schema>> {
  dbPromise ??= openDB<Schema>(DB_NAME, DB_VERSION, {
    upgrade(database, oldVersion) {
      if (oldVersion < 1) {
        database.createObjectStore("rooms", { keyPath: "roomId" });
        database.createObjectStore("corpora", { keyPath: "roomId" });
      }
      if (oldVersion < 2) {
        database.createObjectStore("reports", { keyPath: "roomId" });
      }
    },
    // A newer build in another tab wants to upgrade; the next call opens again.
    blocking(_current, _blocked, event) {
      (event.target as IDBDatabase).close();
      dbPromise = null;
    },
    terminated() {
      dbPromise = null;
    },
  }).catch((error: unknown) => {
    dbPromise = null; // the next call tries again
    throw error;
  });
  return dbPromise;
}

const hasCompression = typeof CompressionStream !== "undefined";

async function gzip(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function gunzip(bytes: Uint8Array): Response {
  return new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip")));
}

/** Null where nothing can be compressed: a room is not worth storing at twice its size. */
export async function packFiles(files: Array<{ buffer: ArrayBuffer; format?: SourceFormat }>): Promise<PackedFile[] | null> {
  if (!hasCompression) return null;
  return Promise.all(files.map(async ({ buffer, format }) => ({ gz: await gzip(new Uint8Array(buffer)), format })));
}

export function unpackFiles(files: PackedFile[]) {
  return Promise.all(files.map(async ({ gz, format }) => ({ buffer: await gunzip(gz).arrayBuffer(), format })));
}

export function metaOf(corpus: Corpus, origin: Origin, excluded: number[], textBytes = 0): RoomMeta {
  const present = presentSpeakers(corpus);
  const meta: RoomMeta = {
    roomId: corpus.roomId,
    roomName: corpus.roomName,
    format: corpus.format,
    messages: corpus.n,
    speakers: corpus.speakers.filter((_, i) => present.has(i)),
    firstTs: corpus.n === 0 ? 0 : corpus.ts[0],
    lastTs: corpus.n === 0 ? 0 : corpus.ts[corpus.n - 1],
    savedAt: Date.now(),
    excluded,
    bytes: corpus.ts.byteLength + corpus.speaker.byteLength + corpus.kind.byteLength + corpus.textOff.byteLength + textBytes,
    parser: origin.parser,
    rereadable: origin.files !== null,
  };
  return { ...meta, outdated: outdated(meta) };
}

/**
 * Write a room and its analysis, or neither: a room that is said not to be
 * saved must not have left its messages behind. `wanted` is asked last thing
 * before writing, because compressing takes long enough for a room to be deleted;
 * null when it no longer is. `basis` is the writing these messages started from,
 * and nothing is written over any other.
 */
export async function saveRoom(
  corpus: Corpus,
  origin: Origin,
  excluded: number[],
  report: Report | null,
  basis: Revision,
  wanted: () => boolean,
): Promise<RoomMeta | null> {
  // Message bodies are ~80% of the payload and gzip to roughly a quarter, which
  // is the difference between comfortably inside the storage quota and not.
  const textGz = hasCompression ? await gzip(new TextEncoder().encode(corpus.text)) : null;
  const stored: StoredCorpus = {
    roomId: corpus.roomId,
    roomName: corpus.roomName,
    format: corpus.format,
    speakers: corpus.speakers,
    n: corpus.n,
    ts: corpus.ts,
    speaker: corpus.speaker,
    kind: corpus.kind,
    textOff: corpus.textOff,
    textGz,
    textRaw: textGz === null ? corpus.text : null,
    skippedLines: corpus.skippedLines,
    nouns: storedNouns(corpus),
  };
  const textBytes = textGz?.byteLength ?? corpus.text.length * 2;

  const database = await db();
  const write = async (from: Origin) => {
    const fileBytes = from.files?.reduce((sum, file) => sum + file.gz.byteLength, 0) ?? 0;
    const meta = { ...metaOf(corpus, from, excluded, textBytes + fileBytes), revision: newRevision() };
    const tx = database.transaction(["rooms", "corpora", "reports"], "readwrite");
    if (basis !== null) {
      const current = await tx.objectStore("rooms").get(corpus.roomId);
      if (current === undefined || revisionIn(current) !== basis) throw new RoomChangedError();
    }
    if (!wanted()) return null;
    // Whatever analysis was there is of another selection of people.
    const reports = tx.objectStore("reports");
    const kept = report === null ? reports.delete(corpus.roomId) : reports.put(storedReport(report));
    await Promise.all([
      tx.objectStore("rooms").put(meta),
      tx.objectStore("corpora").put({ ...stored, parser: from.parser, files: from.files }),
      kept,
      tx.done,
    ]);
    return meta;
  };

  if (origin.files === null) return write(origin);
  // The files are a convenience for later; without room for them, keep the chat.
  return write(origin).catch((error: unknown) => {
    if (error instanceof RoomChangedError) throw error;
    return write({ ...origin, files: null });
  });
}

/** Another selection of people, and the analysis of them. The messages stay as they are. */
export async function saveSelection(roomId: string, excluded: number[], report: Report | null, basis: Revision): Promise<void> {
  const tx = (await db()).transaction(["rooms", "reports"], "readwrite");
  const meta = await tx.objectStore("rooms").get(roomId);
  if (meta === undefined || revisionIn(meta) !== basis) throw new RoomChangedError();
  const reports = tx.objectStore("reports");
  await Promise.all([
    tx.objectStore("rooms").put({ ...meta, excluded, savedAt: Date.now() }),
    report === null ? reports.delete(roomId) : reports.put(storedReport(report)),
    tx.done,
  ]);
}

/** The writing now on disk; null when the room is not there. */
export async function revisionOf(roomId: string): Promise<Revision> {
  const meta = await (await db()).get("rooms", roomId);
  return meta === undefined ? null : revisionIn(meta);
}

/** Keep the nouns of a room that was saved without them, and touch nothing else. */
export async function saveNouns(corpus: Corpus, basis: Revision): Promise<void> {
  const nouns = storedNouns(corpus);
  const tx = (await db()).transaction(["rooms", "corpora"], "readwrite");
  const [meta, stored] = await Promise.all([tx.objectStore("rooms").get(corpus.roomId), tx.objectStore("corpora").get(corpus.roomId)]);
  // They are kept by message index, so they belong to these messages only.
  if (meta !== undefined && stored !== undefined && revisionIn(meta) === basis) await tx.objectStore("corpora").put({ ...stored, nouns });
  await tx.done;
}

export interface LoadedRoom {
  corpus: Corpus;
  origin: Origin;
  excluded: number[];
  revision: Revision;
}

export async function loadCorpus(roomId: string): Promise<LoadedRoom | null> {
  // One transaction, so that both are of the same writing.
  const tx = (await db()).transaction(["rooms", "corpora"]);
  const [stored, meta] = await Promise.all([tx.objectStore("corpora").get(roomId), tx.objectStore("rooms").get(roomId)]);
  if (stored === undefined || meta === undefined) return null;

  const text = stored.textGz !== null ? await gunzip(stored.textGz).text() : (stored.textRaw ?? "");

  // A room saved by an earlier build carries that build's idea of what a photo
  // or a notice is, so the kinds are worked out again.
  const kind = stored.kind.map((_, i) => {
    const speaker = stored.speaker[i];
    return classify(
      text.slice(stored.textOff[i], stored.textOff[i + 1]),
      speaker === NO_SPEAKER ? null : stored.speakers[speaker],
    );
  });

  const corpus: Corpus = {
    roomId: stored.roomId,
    roomName: stored.roomName,
    format: stored.format,
    speakers: stored.speakers,
    n: stored.n,
    ts: stored.ts,
    speaker: stored.speaker,
    kind,
    textOff: stored.textOff,
    text,
    skippedLines: stored.skippedLines,
  };
  if (stored.nouns?.schema === NOUNS_SCHEMA) restoreNouns(corpus, stored.nouns.packed);
  return { corpus, origin: { parser: stored.parser ?? 0, files: stored.files ?? null }, excluded: meta.excluded ?? [], revision: revisionIn(meta) };
}

/**
 * Cache the finished analysis for the room's full range. Only the full range is
 * cached: a narrowed range is a transient view the reader is steering, and
 * re-running it is what makes the slider feel live.
 */
export async function saveReport(report: Report, basis: Revision): Promise<void> {
  const tx = (await db()).transaction(["rooms", "reports"], "readwrite");
  // The room may have been deleted or changed while this was being worked out.
  const meta = await tx.objectStore("rooms").get(report.roomId);
  if (meta !== undefined && revisionIn(meta) === basis) {
    await tx.objectStore("reports").put(storedReport(report));
  }
  await tx.done;
}

const storedReport = (report: Report): StoredReport => ({
  roomId: report.roomId,
  schema: REPORT_VERSION,
  excluded: report.excluded,
  report,
});

const fits = (stored: StoredReport | undefined, excluded: number[]): stored is StoredReport =>
  stored !== undefined && stored.schema === REPORT_VERSION && stored.excluded.join(",") === excluded.join(",");

export async function loadReport(roomId: string, excluded: number[]): Promise<Report | null> {
  const stored = await (await db()).get("reports", roomId);
  return fits(stored, excluded) ? stored.report : null;
}

/** Kept only beside a report of the same people, which a deleted room no longer has. */
export async function saveYears(roomId: string, excluded: number[], years: YearsReport, basis: Revision): Promise<void> {
  const tx = (await db()).transaction(["rooms", "reports"], "readwrite");
  const reports = tx.objectStore("reports");
  const [meta, stored] = await Promise.all([tx.objectStore("rooms").get(roomId), reports.get(roomId)]);
  if (meta !== undefined && revisionIn(meta) === basis && fits(stored, excluded)) await reports.put({ ...stored, years });
  await tx.done;
}

export async function loadYears(roomId: string, excluded: number[]): Promise<YearsReport | null> {
  const stored = await (await db()).get("reports", roomId);
  return fits(stored, excluded) ? (stored.years ?? null) : null;
}

export async function listRooms(): Promise<RoomMeta[]> {
  const rooms = await (await db()).getAll("rooms");
  return rooms.map((room) => ({ ...room, outdated: outdated(room) })).sort((a, b) => b.savedAt - a.savedAt);
}

export async function deleteRoom(roomId: string): Promise<void> {
  const database = await db();
  const tx = database.transaction(["rooms", "corpora", "reports"], "readwrite");
  await Promise.all([
    tx.objectStore("rooms").delete(roomId),
    tx.objectStore("corpora").delete(roomId),
    tx.objectStore("reports").delete(roomId),
    tx.done,
  ]);
}

export async function clearAll(): Promise<void> {
  const database = await db();
  const tx = database.transaction(["rooms", "corpora", "reports"], "readwrite");
  await Promise.all([tx.objectStore("rooms").clear(), tx.objectStore("corpora").clear(), tx.objectStore("reports").clear(), tx.done]);
}
