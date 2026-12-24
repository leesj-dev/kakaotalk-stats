import { useMemo } from "react";
import type { AwardedTitle, Report } from "../analysis";
import { seriesColor } from "../charts/palette";

export interface SpeakerView {
  index: number;
  name: string;
  color: string;
  /** Palette slot, or −1 when this person folded into "그 외". */
  slot: number;
}

/**
 * The people, in a fixed display order with fixed colours.
 *
 * Order and slot come from the roster, which is computed once from the whole
 * corpus — so narrowing the date range or hiding a person never repaints
 * anyone else. A reader who learned "나린 is orange" keeps that.
 */
export function useSpeakers(report: Report, limit = 8): SpeakerView[] {
  return useMemo(
    () =>
      report.order
        .filter((index) => report.traits[index]?.messages > 0)
        .slice(0, limit)
        .map((index) => ({
          index,
          name: report.speakers[index],
          slot: report.slot[index],
          color: seriesColor(report.slot[index]),
        })),
    [report, limit],
  );
}

/** Everyone past the last colour, as one entry; null when nobody is left over. */
export function othersOf(report: Report, shown: SpeakerView[]): { label: string; color: string; members: number[] } | null {
  const members = report.order.filter((s) => report.traits[s].messages > 0 && !shown.some((v) => v.index === s));
  return members.length === 0 ? null : { label: `그 외 ${members.length}명`, color: "var(--c-s-other)", members };
}

/** Fewer replies than this say little about how fast somebody is. */
export const REPLIES_ENOUGH = 20;

/** Among everybody, not only the ones with a colour of their own. */
export function fastestReplier(report: Report): number | null {
  const share = (s: number) => report.replies.perSpeaker[s].within1min;
  const able = report.order.filter((s) => report.traits[s]?.messages > 0 && report.replies.perSpeaker[s]?.count >= REPLIES_ENOUGH);
  return able.length === 0 ? null : able.reduce((a, b) => (share(b) > share(a) ? b : a));
}

/** One title per person, so a short list still names everybody it can. */
export function titleEach(report: Report, limit: number): AwardedTitle[] {
  const seen = new Set<number>();
  const out: AwardedTitle[] = [];
  for (const t of report.titles) {
    if (seen.has(t.speaker) || out.length === limit) continue;
    seen.add(t.speaker);
    out.push(t);
  }
  return out;
}

export function legendOf(speakers: SpeakerView[]) {
  return speakers.map((s) => ({ label: s.name, color: s.color }));
}

export const pct = (v: number, digits = 0) =>
  Number.isFinite(v) ? `${(v * 100).toFixed(digits)}%` : "—";

export const count = (v: number) => v.toLocaleString("ko-KR");
