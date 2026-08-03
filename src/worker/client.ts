import * as Comlink from "comlink";
import type {
  AnalyzeApi,
  Prepared,
  PrepareInput,
  ProgressUpdate,
  SpeakerSummary,
} from "./analyze.worker";
import type { Range, Report } from "../analysis";
import type { RoomMeta } from "./db";

export type { ProgressUpdate, Prepared, SpeakerSummary, RoomMeta };

let worker: Worker | null = null;
let api: Comlink.Remote<AnalyzeApi> | null = null;

function remote(): Comlink.Remote<AnalyzeApi> {
  if (api === null) {
    worker = new Worker(new URL("./analyze.worker.ts", import.meta.url), { type: "module" });
    api = Comlink.wrap<AnalyzeApi>(worker);
  }
  return api;
}

type OnProgress = (update: ProgressUpdate) => void;

function proxied(onProgress?: OnProgress) {
  return onProgress === undefined ? undefined : Comlink.proxy(onProgress);
}

export function prepare(input: PrepareInput, onProgress?: OnProgress): Promise<Prepared> {
  // The file buffers move rather than copy — a 19 MB export should cross the
  // boundary once, not twice.
  const transfer = input.files.map((f) => f.buffer);
  return remote().prepare(Comlink.transfer(input, transfer), proxied(onProgress));
}

export function run(
  roomId: string,
  excluded: number[],
  roomName: string | null,
  onProgress?: OnProgress,
) {
  return remote().run(roomId, excluded, roomName, proxied(onProgress));
}

export function openRoom(roomId: string, excluded: number[], onProgress?: OnProgress) {
  return remote().openRoom(roomId, excluded, proxied(onProgress));
}

export function setRange(
  roomId: string,
  excluded: number[],
  range: Range | null,
  onProgress?: OnProgress,
): Promise<Report> {
  return remote().setRange(roomId, excluded, range, proxied(onProgress));
}

export function setExcluded(
  roomId: string,
  excluded: number[],
  onProgress?: OnProgress,
): Promise<Report> {
  return remote().setExcluded(roomId, excluded, proxied(onProgress));
}

export function speakersOf(roomId: string): Promise<SpeakerSummary[]> {
  return remote().speakersOf(roomId);
}

export function listRooms(): Promise<RoomMeta[]> {
  return remote().listRooms();
}

export function deleteRoom(roomId: string): Promise<void> {
  return remote().deleteRoom(roomId);
}

export function deleteEverything(): Promise<void> {
  return remote().deleteEverything();
}
