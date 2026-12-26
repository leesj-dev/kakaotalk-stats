import { useMemo } from "react";
import type { Report } from "../analysis";
import { seriesColor } from "../charts/palette";

export interface SpeakerView {
  index: number;
  name: string;
  color: string;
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
          color: seriesColor(report.slot[index]),
        })),
    [report, limit],
  );
}

/** One bar each, in the order and colour of `speakers`; `values` is indexed by speaker. */
export function barsOf(speakers: SpeakerView[], values: ArrayLike<number>) {
  return speakers.map((s) => ({ key: String(s.index), label: s.name, value: values[s.index], color: s.color }));
}

/** Everyone past the last colour, as one entry; null when nobody is left over. */
export function othersOf(
  report: Report,
  shown: SpeakerView[],
): { label: string; color: string; members: number[] } | null {
  const members = report.order.filter((s) => report.traits[s].messages > 0 && !shown.some((v) => v.index === s));
  return members.length === 0 ? null : { label: `그 외 ${members.length}명`, color: "var(--c-s-other)", members };
}

/** Fewer replies than this say little about how fast somebody is. */
export const REPLIES_ENOUGH = 20;

/** Among everybody, not only the ones with a colour of their own. */
export function fastestReplier(report: Report): number | null {
  const share = (s: number) => report.replies.bySpeaker[s].within1min;
  const able = report.order.filter(
    (s) => report.traits[s]?.messages > 0 && report.replies.bySpeaker[s]?.count >= REPLIES_ENOUGH,
  );
  return able.length === 0 ? null : able.reduce((a, b) => (share(b) > share(a) ? b : a));
}

export function legendOf(speakers: SpeakerView[]) {
  return speakers.map((s) => ({ label: s.name, color: s.color }));
}
