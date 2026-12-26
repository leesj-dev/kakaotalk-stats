import { create } from "zustand";
import { latestYears, type Range, type Report, type YearsReport } from "../analysis";
import * as worker from "../worker/client";
import type { Prepared, ProgressUpdate, RoomMeta } from "../worker/client";

type Screen = "upload" | "speakers" | "report" | "compare";

interface SessionState {
  screen: Screen;
  rooms: RoomMeta[];
  activeRoomId: string | null;
  report: Report | null;
  /** Reports for every loaded room, so the compare tab has something to compare. */
  reports: Record<string, Report>;
  /** The last pair of years compared, so leaving the page and coming back costs nothing. */
  yearly: { key: string; data: YearsReport } | null;
  /** Parsed-but-not-yet-analysed room, waiting on the speaker picker. */
  pending: (Prepared & { excluded: number[] }) | null;
  busy: ProgressUpdate | null;
  error: string | null;
  warning: string | null;
  /** Held during a re-analysis so the old charts stay visible instead of flashing. */
  refreshing: boolean;

  init(): Promise<void>;
  /** Take in what other tabs saved or deleted while this one was out of sight. */
  sync(): Promise<void>;
  /** `into` is a saved room to add the files to; without it they become a new one. */
  addFiles(files: File[], into?: string): Promise<void>;
  confirmSpeakers(excluded: number[], roomName: string): Promise<void>;
  cancelPending(): void;
  openRoom(roomId: string): Promise<void>;
  loadAllReports(): Promise<void>;
  changeRange(range: Range | null): Promise<void>;
  changeExcluded(excluded: number[]): Promise<void>;
  compareYears(before: number, after: number, whole: boolean): Promise<void>;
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

/** How often files were added to a room: what was compared before that no longer holds. */
const revisions = new Map<string, number>();

export function yearsKey(report: Report, before: number, after: number, whole: boolean): string {
  return [report.roomId, revisions.get(report.roomId) ?? 0, report.excluded.join("."), before, after, whole].join("|");
}

/** Comparisons done or under way, so one worked out ahead of time is not started again. */
const comparisons = new Map<string, Promise<YearsReport>>();
const COMPARISONS_KEPT = 8;

function yearsOnce(report: Report, before: number, after: number, whole: boolean): Promise<YearsReport> {
  const key = yearsKey(report, before, after, whole);
  const known = comparisons.get(key);
  if (known !== undefined) return known;
  const made = worker.years(report.roomId, report.excluded, before, after, whole);
  comparisons.set(key, made);
  for (const old of comparisons.keys()) {
    if (comparisons.size <= COMPARISONS_KEPT) break;
    comparisons.delete(old);
  }
  made.catch(() => comparisons.delete(key)); // the next visit tries again
  return made;
}

/** Have the comparison ready before the reader opens its page. */
function readyYears(report: Report): void {
  const pair = latestYears(report.fullRange);
  if (pair !== null) yearsOnce(report, ...pair, false).catch(() => undefined);
}

/** The newest request; an older one that finishes late is dropped. */
let wantedYears = "";

/**
 * Counts everything that decides what the report page shows. A re-analysis
 * remembers the number it started at and puts nothing on screen once another
 * one, or another room, has been asked for.
 */
let shownBy = 0;

/** What the page is on its way to, which `report` trails until the worker is done. */
let heading: { roomId: string; range: Range | null; excluded: number[] } | null = null;

function headingOf(roomId: string, report: Report) {
  if (heading?.roomId === roomId) return heading;
  const { range, fullRange, excluded } = report;
  const whole = range.from <= fullRange.from && range.to >= fullRange.to;
  return { roomId, range: whole ? null : range, excluded };
}

export const useSession = create<SessionState>((set, get) => ({
  screen: "upload",
  rooms: [],
  activeRoomId: null,
  report: null,
  reports: {},
  yearly: null,
  pending: null,
  busy: null,
  error: null,
  warning: null,
  refreshing: false,

  async init() {
    try {
      set({ rooms: await worker.listRooms() });
    } catch (error) {
      // Private mode or a blocked IndexedDB — the app still works per-session.
      set({ rooms: [], error: error instanceof worker.WorkerFailedError ? messageOf(error) : null });
    }
  },

  async sync() {
    if (get().busy !== null || get().refreshing) return;
    const saved = await worker.listRooms().catch(() => null);
    if (saved === null || get().busy !== null || get().refreshing) return;
    set((state) => {
      const here = state.rooms.filter((r) => r.unsaved);
      const rooms = [...here, ...saved.filter((r) => !here.some((h) => h.roomId === r.roomId))];
      const reports = { ...state.reports };
      for (const old of state.rooms) {
        const now = rooms.find((r) => r.roomId === old.roomId);
        if (now !== undefined && now.revision === old.revision && now.excluded.join() === old.excluded.join()) continue;
        // Read again the next time it is opened; the page on screen stays until then.
        delete reports[old.roomId];
        revisions.set(old.roomId, (revisions.get(old.roomId) ?? 0) + 1);
      }
      return { rooms, reports };
    });
  },

  async addFiles(files, into) {
    set({ busy: { stage: "준비 중", done: 0, total: 1 }, error: null, warning: null });
    try {
      const roomId = newRoomId();
      const payload = await Promise.all(
        files.map(async (file) => ({ name: file.name, buffer: await file.arrayBuffer() })),
      );

      // Parse first and stop: the reader gets to drop bots before the expensive
      // half of the pipeline runs.
      const prepared = await worker.prepare({ files: payload, roomId, into }, (update) => set({ busy: update }));

      // The people left out of a saved room stay left out; only newcomers are guessed at.
      const known = prepared.update?.knownSpeakers ?? 0;
      const left = new Set(into === undefined ? [] : excludedOf(get(), into));
      const excluded = prepared.speakers
        .filter((s) => (s.index < known ? left.has(s.index) : s.looksLikeBot))
        .map((s) => s.index);

      set({ pending: { ...prepared, excluded }, screen: "speakers", busy: null, warning: prepared.warning });
    } catch (error) {
      set({ busy: null, error: messageOf(error) });
    }
  },

  async confirmSpeakers(excluded, roomName) {
    const pending = get().pending;
    if (pending === null) return;

    set({ busy: { stage: "분석 시작", done: 0, total: 1 }, error: null });
    try {
      const result = await worker.run(pending.roomId, excluded, roomName, (update) => set({ busy: update }));
      if (get().pending !== pending) {
        // Called off just after it was saved: it is in the list, but not opened.
        await get().init();
        set({ busy: null });
        return;
      }
      shownBy++;
      heading = null;
      // Not `pending.roomId` when the files were added to a saved room.
      const { roomId } = result.meta;
      revisions.set(roomId, (revisions.get(roomId) ?? 0) + 1);
      set((state) => ({
        rooms: [result.meta, ...state.rooms.filter((r) => r.roomId !== roomId)],
        reports: { ...state.reports, [roomId]: result.report },
        activeRoomId: roomId,
        report: result.report,
        pending: null,
        screen: "report",
        busy: null,
        refreshing: false,
        warning: result.warning ?? state.warning,
      }));
      readyYears(result.report);
    } catch (error) {
      set({ busy: null, error: get().pending === pending ? messageOf(error) : null });
    }
  },

  cancelPending() {
    const pending = get().pending;
    if (pending !== null) worker.discard(pending.roomId).catch(() => undefined);
    set({ pending: null, screen: "upload" });
  },

  async openRoom(roomId) {
    // Already open: go back to it as it was left, filters included.
    if (get().activeRoomId === roomId && get().report !== null && get().reports[roomId] !== undefined) {
      set({ screen: "report" });
      return;
    }
    const cached = get().reports[roomId];
    shownBy++;
    heading = null;
    if (cached !== undefined) {
      set({ activeRoomId: roomId, report: cached, screen: "report", refreshing: false });
      readyYears(cached);
      return;
    }
    set({ busy: { stage: "불러오는 중", done: 0, total: 1 }, error: null, refreshing: false });
    try {
      const report = await worker.openRoom(roomId, excludedOf(get(), roomId), (update) => set({ busy: update }));
      set((state) => ({
        activeRoomId: roomId,
        report,
        reports: { ...state.reports, [roomId]: report },
        screen: "report",
        busy: null,
      }));
      readyYears(report);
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
        if (!get().rooms.some((r) => r.roomId === missing[i].roomId)) continue; // deleted meanwhile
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
    const { activeRoomId: roomId, report } = get();
    if (roomId === null || report === null) return;
    const request = ++shownBy;
    const { excluded } = headingOf(roomId, report);
    heading = { roomId, range, excluded };

    const whole = get().reports[roomId];
    if (range === null && whole !== undefined && whole.excluded.join() === excluded.join()) {
      set({ report: whole, refreshing: false });
      return;
    }

    // Hold the previous render while this runs — a skeleton flash on refetch
    // costs more than the wait it hides.
    set({ refreshing: true });
    try {
      const next = await worker.setRange(roomId, excluded, range);
      if (request !== shownBy) return;
      set((state) => ({
        report: next,
        // Only the full-range report is worth keeping for the compare tab.
        reports: range === null ? { ...state.reports, [roomId]: next } : state.reports,
        refreshing: false,
      }));
    } catch (error) {
      if (request !== shownBy) return;
      heading = null;
      set({ refreshing: false, error: messageOf(error) });
    }
  },

  async changeExcluded(excluded) {
    const { activeRoomId: roomId, report } = get();
    if (roomId === null || report === null) return;
    const request = ++shownBy;
    const { range } = headingOf(roomId, report);
    heading = { roomId, range, excluded };

    set({ refreshing: true });
    try {
      const { whole, shown, saved } = await worker.setExcluded(roomId, excluded, range);
      // Kept even when the reader has moved on, unless the room is gone or the
      // selection has changed again.
      const latest = heading?.roomId !== roomId || heading.excluded.join() === excluded.join();
      if (latest && get().rooms.some((r) => r.roomId === roomId)) {
        set((state) => ({
          reports: { ...state.reports, [roomId]: whole },
          rooms: state.rooms.map((r) => (r.roomId === roomId ? { ...r, excluded, unsaved: r.unsaved && !saved } : r)),
          // The reader left this room and came back to it before this was done.
          report: request !== shownBy && heading === null && state.activeRoomId === roomId ? whole : state.report,
          warning: saved
            ? state.warning
            : "바꾼 대화자 설정을 브라우저에 저장하지 못했습니다. 다음에 열면 이전 설정으로 돌아갑니다.",
        }));
      }
      if (request === shownBy) {
        set({ report: shown, refreshing: false });
        readyYears(whole);
      }
    } catch (error) {
      if (request !== shownBy) return;
      heading = null;
      set({ refreshing: false, error: messageOf(error) });
    }
  },

  async compareYears(before, after, whole) {
    const { report } = get();
    if (report === null) return;
    const key = yearsKey(report, before, after, whole);
    wantedYears = key;
    if (get().yearly?.key === key) return;
    const data = await yearsOnce(report, before, after, whole);
    // The reader may have picked another pair, or deleted the room, meanwhile.
    if (wantedYears === key && get().rooms.some((r) => r.roomId === report.roomId)) set({ yearly: { key, data } });
  },

  async removeRoom(roomId) {
    if (get().activeRoomId === roomId) shownBy++;
    await worker.deleteRoom(roomId);
    for (const key of comparisons.keys()) if (key.startsWith(`${roomId}|`)) comparisons.delete(key);
    set((state) => {
      const reports = { ...state.reports };
      delete reports[roomId];
      const rooms = state.rooms.filter((r) => r.roomId !== roomId);
      const wasActive = state.activeRoomId === roomId;
      return {
        rooms,
        reports,
        yearly: state.yearly?.data.after.roomId === roomId ? null : state.yearly,
        activeRoomId: wasActive ? null : state.activeRoomId,
        report: wasActive ? null : state.report,
        screen: wasActive ? "upload" : state.screen,
        refreshing: wasActive ? false : state.refreshing,
      };
    });
  },

  async removeEverything() {
    shownBy++;
    await worker.deleteEverything();
    comparisons.clear();
    set({
      refreshing: false,
      rooms: [],
      reports: {},
      yearly: null,
      activeRoomId: null,
      report: null,
      screen: "upload",
    });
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
