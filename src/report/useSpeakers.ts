import { useMemo } from "react";
import type { Report } from "../analysis";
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

export function legendOf(speakers: SpeakerView[]) {
  return speakers.map((s) => ({ label: s.name, color: s.color }));
}

export const pct = (v: number, digits = 0) =>
  Number.isFinite(v) ? `${(v * 100).toFixed(digits)}%` : "—";

export const count = (v: number) => v.toLocaleString("ko-KR");
