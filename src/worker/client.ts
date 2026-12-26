import * as Comlink from "comlink";
import type { Range, Report, YearsReport } from "../analysis";
import type { AnalyzeApi } from "./analyze.worker";
import type { RoomMeta } from "./db";
import type { Prepared, PrepareInput, ProgressUpdate, SpeakerSummary } from "./types";

export type { ProgressUpdate, Prepared, SpeakerSummary, RoomMeta };

/** The worker did not start, or died. The next call starts another. */
export class WorkerFailedError extends Error {
  constructor() {
    super(
      "분석 프로그램을 실행하지 못했습니다. 인터넷 연결을 확인하고 다시 시도하세요. 계속 실패하면 페이지를 새로 고치세요.",
    );
    this.name = "WorkerFailedError";
  }
}

let api: Comlink.Remote<AnalyzeApi> | null = null;
/** Calls not answered yet. A dead worker never will, and Comlink does not notice. */
const waiting = new Set<(error: Error) => void>();

function remote(): Comlink.Remote<AnalyzeApi> {
  if (api === null) {
    const worker = new Worker(new URL("./analyze.worker.ts", import.meta.url), { type: "module" });
    const fail = () => {
      worker.terminate();
      api = null;
      const calls = [...waiting];
      waiting.clear();
      for (const reject of calls) reject(new WorkerFailedError());
    };
    worker.addEventListener("error", fail, { once: true });
    worker.addEventListener("messageerror", fail, { once: true });
    api = Comlink.wrap<AnalyzeApi>(worker);
  }
  return api;
}

function call<T>(ask: (api: Comlink.Remote<AnalyzeApi>) => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const answer = ask(remote());
    waiting.add(reject);
    answer.then(resolve, reject).finally(() => waiting.delete(reject));
  });
}

type OnProgress = (update: ProgressUpdate) => void;

function proxied(onProgress?: OnProgress) {
  return onProgress === undefined ? undefined : Comlink.proxy(onProgress);
}

export function prepare(input: PrepareInput, onProgress?: OnProgress): Promise<Prepared> {
  // The file buffers move rather than copy — a 19 MB export should cross the
  // boundary once, not twice.
  const transfer = input.files.map((f) => f.buffer);
  return call((api) => api.prepare(Comlink.transfer(input, transfer), proxied(onProgress)));
}

export function run(roomId: string, excluded: number[], roomName: string | null, onProgress?: OnProgress) {
  return call((api) => api.run(roomId, excluded, roomName, proxied(onProgress)));
}

export function openRoom(roomId: string, excluded: number[], onProgress?: OnProgress) {
  return call((api) => api.openRoom(roomId, excluded, proxied(onProgress)));
}

export function setRange(
  roomId: string,
  excluded: number[],
  range: Range | null,
  onProgress?: OnProgress,
): Promise<Report> {
  return call((api) => api.setRange(roomId, excluded, range, proxied(onProgress)));
}

export function setExcluded(
  roomId: string,
  excluded: number[],
  range: Range | null,
  onProgress?: OnProgress,
): Promise<{ whole: Report; shown: Report; saved: boolean }> {
  return call((api) => api.setExcluded(roomId, excluded, range, proxied(onProgress)));
}

export function lookup(roomId: string, excluded: number[], range: Range, query: string) {
  return call((api) => api.lookup(roomId, excluded, range, query));
}

export function years(
  roomId: string,
  excluded: number[],
  before: number,
  after: number,
  whole: boolean,
): Promise<YearsReport> {
  return call((api) => api.years(roomId, excluded, before, after, whole));
}

export function speakersOf(roomId: string): Promise<SpeakerSummary[]> {
  return call((api) => api.speakersOf(roomId));
}

export function listRooms(): Promise<RoomMeta[]> {
  return call((api) => api.listRooms());
}

export function discard(roomId: string): Promise<void> {
  return call((api) => api.discard(roomId));
}

export function deleteRoom(roomId: string): Promise<void> {
  return call((api) => api.deleteRoom(roomId));
}

export function deleteEverything(): Promise<void> {
  return call((api) => api.deleteEverything());
}
