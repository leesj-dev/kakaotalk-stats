import { create } from "zustand";
import type { Range, Report } from "../analysis";
import type { SourceFormat } from "../parser";
import * as worker from "../worker/client";
import type { Prepared, ProgressUpdate, RoomMeta } from "../worker/client";

export type Screen = "upload" | "speakers" | "report" | "compare";

interface SessionState {
  screen: Screen;
  rooms: RoomMeta[];
  activeRoomId: string | null;
  report: Report | null;
  /** Reports for every loaded room, so the compare tab has something to compare. */
  reports: Record<string, Report>;
  /** Parsed-but-not-yet-analysed room, waiting on the speaker picker. */
  pending: Prepared | null;
  busy: ProgressUpdate | null;
  error: string | null;
  warning: string | null;
  /** Held during a re-analysis so the old charts stay visible instead of flashing. */
  refreshing: boolean;

  init(): Promise<void>;
  addFiles(files: File[], format?: SourceFormat): Promise<void>;
  confirmSpeakers(excluded: number[], roomName: string): Promise<void>;
  cancelPending(): void;
  openRoom(roomId: string): Promise<void>;
  loadAllReports(): Promise<void>;
  changeRange(range: Range | null): Promise<void>;
  changeExcluded(excluded: number[]): Promise<void>;
  removeRoom(roomId: string): Promise<void>;
  removeEverything(): Promise<void>;
  goto(screen: Screen): void;
  dismissWarning(): void;
  dismissError(): void;
}

function newRoomId(): string {
  return `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "알 수 없는 오류가 발생했습니다.";
}

function excludedOf(state: { rooms: RoomMeta[] }, roomId: string): number[] {
  return state.rooms.find((r) => r.roomId === roomId)?.excluded ?? [];
}

export const useSession = create<SessionState>((set, get) => ({
  screen: "upload",
  rooms: [],
  activeRoomId: null,
  report: null,
  reports: {},
  pending: null,
  busy: null,
  error: null,
  warning: null,
  refreshing: false,

  async init() {
    try {
      set({ rooms: await worker.listRooms() });
    } catch {
      // Private mode or a blocked IndexedDB — the app still works per-session.
      set({ rooms: [] });
    }
  },

  async addFiles(files, format) {
    set({ busy: { stage: "준비 중", done: 0, total: 1 }, error: null, warning: null });
    try {
      const roomId = newRoomId();
      const payload = await Promise.all(
        files.map(async (file) => ({ name: file.name, buffer: await file.arrayBuffer() })),
      );

      // Parse first and stop: the reader gets to drop bots before the expensive
      // half of the pipeline runs.
      const prepared = await worker.prepare({ files: payload, roomId, format }, (update) =>
        set({ busy: update }),
      );

      set({ pending: prepared, screen: "speakers", busy: null, warning: prepared.warning });
    } catch (error) {
      set({ busy: null, error: messageOf(error) });
    }
  },

  async confirmSpeakers(excluded, roomName) {
    const pending = get().pending;
    if (pending === null) return;

    set({ busy: { stage: "분석 시작", done: 0, total: 1 }, error: null });
    try {
      const result = await worker.run(pending.roomId, excluded, roomName, (update) =>
        set({ busy: update }),
      );
      set((state) => ({
        rooms: [result.meta, ...state.rooms.filter((r) => r.roomId !== pending.roomId)],
        reports: { ...state.reports, [pending.roomId]: result.report },
        activeRoomId: pending.roomId,
        report: result.report,
        pending: null,
        screen: "report",
        busy: null,
        warning: result.warning ?? state.warning,
      }));
    } catch (error) {
      set({ busy: null, error: messageOf(error) });
    }
  },

  cancelPending() {
    set({ pending: null, screen: "upload" });
  },

  async openRoom(roomId) {
    const cached = get().reports[roomId];
    if (cached !== undefined) {
      set({ activeRoomId: roomId, report: cached, screen: "report" });
      return;
    }
    set({ busy: { stage: "불러오는 중", done: 0, total: 1 }, error: null });
    try {
      const report = await worker.openRoom(roomId, excludedOf(get(), roomId), (update) =>
        set({ busy: update }),
      );
      set((state) => ({
        activeRoomId: roomId,
        report,
        reports: { ...state.reports, [roomId]: report },
        screen: "report",
        busy: null,
      }));
    } catch (error) {
      set({ busy: null, error: messageOf(error) });
    }
  },

  async loadAllReports() {
    const { rooms, reports } = get();
    const missing = rooms.filter((r) => reports[r.roomId] === undefined);
    if (missing.length === 0) return;

    set({ busy: { stage: "채팅방 불러오는 중", done: 0, total: missing.length } });
    try {
      for (let i = 0; i < missing.length; i++) {
        const report = await worker.openRoom(missing[i].roomId, missing[i].excluded);
        set((state) => ({
          reports: { ...state.reports, [missing[i].roomId]: report },
          busy: { stage: "채팅방 불러오는 중", done: i + 1, total: missing.length },
        }));
      }
      set({ busy: null });
    } catch (error) {
      set({ busy: null, error: messageOf(error) });
    }
  },

  async changeRange(range) {
    const { activeRoomId, report } = get();
    if (activeRoomId === null || report === null) return;

    // Hold the previous render while this runs — a skeleton flash on refetch
    // costs more than the wait it hides.
    set({ refreshing: true });
    try {
      const next = await worker.setRange(activeRoomId, report.excluded, range);
      set((state) => ({
        report: next,
        // Only the full-range report is worth keeping for the compare tab.
        reports: range === null ? { ...state.reports, [activeRoomId]: next } : state.reports,
        refreshing: false,
      }));
    } catch (error) {
      set({ refreshing: false, error: messageOf(error) });
    }
  },

  async changeExcluded(excluded) {
    const { activeRoomId } = get();
    if (activeRoomId === null) return;

    set({ refreshing: true });
    try {
      const next = await worker.setExcluded(activeRoomId, excluded);
      set((state) => ({
        report: next,
        reports: { ...state.reports, [activeRoomId]: next },
        rooms: state.rooms.map((r) => (r.roomId === activeRoomId ? { ...r, excluded } : r)),
        refreshing: false,
      }));
    } catch (error) {
      set({ refreshing: false, error: messageOf(error) });
    }
  },

  async removeRoom(roomId) {
    await worker.deleteRoom(roomId);
    set((state) => {
      const reports = { ...state.reports };
      delete reports[roomId];
      const rooms = state.rooms.filter((r) => r.roomId !== roomId);
      const wasActive = state.activeRoomId === roomId;
      return {
        rooms,
        reports,
        activeRoomId: wasActive ? null : state.activeRoomId,
        report: wasActive ? null : state.report,
        screen: wasActive ? "upload" : state.screen,
      };
    });
  },

  async removeEverything() {
    await worker.deleteEverything();
    set({ rooms: [], reports: {}, activeRoomId: null, report: null, screen: "upload" });
  },

  goto(screen) {
    set({ screen });
  },

  dismissWarning() {
    set({ warning: null });
  },

  dismissError() {
    set({ error: null });
  },
}));
