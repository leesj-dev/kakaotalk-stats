import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Report } from "../analysis";
import { REPORT_SCHEMA } from "../analysis";
import type { Corpus, SourceFormat } from "../parser";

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
}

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
}

/**
 * The finished analysis, cached so reopening a room does not re-run the whole
 * pipeline. Tagged with the schema and the speaker selection it was built from,
 * because either changing invalidates it.
 */
interface StoredReport {
  roomId: string;
  schema: number;
  excluded: number[];
  report: Report;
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
  });
  return dbPromise;
}

const hasCompression = typeof CompressionStream !== "undefined";

async function gzip(text: string): Promise<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function gunzip(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

export async function saveCorpus(corpus: Corpus, excluded: number[]): Promise<RoomMeta> {
  // Message bodies are ~80% of the payload and gzip to roughly a quarter, which
  // is the difference between comfortably inside the storage quota and not.
  const textGz = hasCompression ? await gzip(corpus.text) : null;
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
  };

  const meta: RoomMeta = {
    roomId: corpus.roomId,
    roomName: corpus.roomName,
    format: corpus.format,
    messages: corpus.n,
    speakers: corpus.speakers,
    firstTs: corpus.n === 0 ? 0 : corpus.ts[0],
    lastTs: corpus.n === 0 ? 0 : corpus.ts[corpus.n - 1],
    savedAt: Date.now(),
    excluded,
    bytes:
      corpus.ts.byteLength +
      corpus.speaker.byteLength +
      corpus.kind.byteLength +
      corpus.textOff.byteLength +
      (textGz?.byteLength ?? corpus.text.length * 2),
  };

  const database = await db();
  const tx = database.transaction(["rooms", "corpora"], "readwrite");
  await Promise.all([tx.objectStore("rooms").put(meta), tx.objectStore("corpora").put(stored), tx.done]);
  return meta;
}

export async function loadCorpus(roomId: string): Promise<Corpus | null> {
  const stored = await (await db()).get("corpora", roomId);
  if (stored === undefined) return null;

  const text = stored.textGz !== null ? await gunzip(stored.textGz) : (stored.textRaw ?? "");

  return {
    roomId: stored.roomId,
    roomName: stored.roomName,
    format: stored.format,
    speakers: stored.speakers,
    n: stored.n,
    ts: stored.ts,
    speaker: stored.speaker,
    kind: stored.kind,
    textOff: stored.textOff,
    text,
    skippedLines: stored.skippedLines,
  };
}

/**
 * Cache the finished analysis for the room's full range. Only the full range is
 * cached: a narrowed range is a transient view the reader is steering, and
 * re-running it is what makes the slider feel live.
 */
export async function saveReport(report: Report): Promise<void> {
  await (
    await db()
  ).put("reports", {
    roomId: report.roomId,
    schema: report.schema,
    excluded: report.excluded,
    report,
  });
}

export async function loadReport(roomId: string, excluded: number[]): Promise<Report | null> {
  const stored = await (await db()).get("reports", roomId);
  if (stored === undefined) return null;
  if (stored.schema !== REPORT_SCHEMA) return null;
  if (stored.excluded.join(",") !== excluded.join(",")) return null;
  return stored.report;
}

export async function listRooms(): Promise<RoomMeta[]> {
  const rooms = await (await db()).getAll("rooms");
  return rooms.sort((a, b) => b.savedAt - a.savedAt);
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
