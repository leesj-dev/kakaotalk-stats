import type { Report } from "../analysis";
import { PARSER_SCHEMA, reparse, type Corpus } from "../parser";
import * as db from "./db";
import type { Origin, RoomMeta } from "./db";
import type { ProgressFn } from "./types";

/**
 * Keyed by room, except that a room with files being added to it waits under
 * the id of that upload until the reader confirms. Its corpus carries the real id.
 */
export const rooms = new Map<string, Corpus>();

/** What each corpus above was made from. */
const origins = new WeakMap<Corpus, Origin>();
export const originOf = (corpus: Corpus): Origin => origins.get(corpus) ?? { parser: PARSER_SCHEMA, files: null };

/** Rooms deleted while something was still being worked out for them. */
const deleted = new Set<string>();
export const gone = (roomId: string) => deleted.has(roomId);

/** The writing each corpus was read from or added to; null while it is only here. */
const bases = new WeakMap<Corpus, db.Revision>();
export const basisOf = (corpus: Corpus) => bases.get(corpus) ?? null;

export class RoomGoneError extends Error {
  constructor() {
    super("저장된 대화를 찾지 못했습니다.");
  }
}

/** Rooms with more messages here than on disk, whose stored analysis is out of date. */
export const ahead = new Set<string>();

/** Keep a corpus at hand, with what it was made from and the writing it goes back to. */
export function hold(roomId: string, corpus: Corpus, origin: Origin, basis: db.Revision): void {
  origins.set(corpus, origin);
  bases.set(corpus, basis);
  rooms.set(roomId, corpus);
}

/** What is on disk is now this corpus. */
export function written(corpus: Corpus, meta: RoomMeta): void {
  bases.set(corpus, meta.revision);
  ahead.delete(corpus.roomId);
}

/** Drop a room, and whatever is still being worked out for it. */
export function forget(roomId: string): void {
  deleted.add(roomId);
  rooms.delete(roomId);
}

/** Under way, so that a room asked for twice is not read, or read again, twice. */
const loading = new Map<string, Promise<Corpus>>();

export async function ensureCorpus(roomId: string, progress?: ProgressFn): Promise<Corpus> {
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

export async function matchesDisk(corpus: Corpus): Promise<boolean> {
  const basis = basisOf(corpus);
  if (basis === null) return true;
  return db.revisionOf(corpus.roomId).then(
    (revision) => revision === basis,
    () => true,
  );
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
    const fresh = await db
      .unpackFiles(files)
      .then((unpacked) => reparse(loaded.corpus, unpacked))
      .catch(() => null);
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

  hold(roomId, corpus, origin, revision);
  return corpus;
}

/** Write only the selection, unless the messages themselves were never stored. */
export async function saveSelection(corpus: Corpus, excluded: number[], report: Report | null): Promise<boolean> {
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
  written(corpus, meta);
  return true;
}
