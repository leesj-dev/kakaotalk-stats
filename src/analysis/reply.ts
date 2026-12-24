import { SOURCE_RESOLUTION_MS } from "../parser";
import { hourOf, monthIndex } from "./dates";
import { REPLY_CAP_MS } from "./sessions";
import { medianSorted, quantileSorted } from "./stats";
import type { View } from "./view";

/**
 * Every "B answered A" moment in the timeline.
 *
 * Collected once and consumed by both the reply-speed and the relationship
 * passes, so the two can never disagree about what counts as a reply.
 */
export interface ReplyEvents {
  n: number;
  /** who answered */
  responder: Uint16Array;
  /** who they answered */
  target: Uint16Array;
  gapMs: Float64Array;
  ts: Float64Array;
}

export function collectReplies(view: View, capMs = REPLY_CAP_MS): ReplyEvents {
  const { idx, corpus } = view;
  const responder = new Uint16Array(idx.length);
  const target = new Uint16Array(idx.length);
  const gapMs = new Float64Array(idx.length);
  const ts = new Float64Array(idx.length);
  let n = 0;

  for (let k = 1; k < idx.length; k++) {
    const cur = idx[k];
    const prev = idx[k - 1];
    const a = corpus.speaker[prev];
    const b = corpus.speaker[cur];
    if (a === b) continue;
    // Real timestamps, seconds included where the export has them — so this is
    // never negative and never needs the clamp that quietly biased v1 toward zero.
    const gap = corpus.ts[cur] - corpus.ts[prev];
    if (gap > capMs) continue;
    responder[n] = b;
    target[n] = a;
    gapMs[n] = gap;
    ts[n] = corpus.ts[cur];
    n++;
  }

  return {
    n,
    responder: responder.subarray(0, n),
    target: target.subarray(0, n),
    gapMs: gapMs.subarray(0, n),
    ts: ts.subarray(0, n),
  };
}

/**
 * Position of a gap on the reply axis, 0–1.
 *
 * A plain log axis cannot place zero, and on a txt export — which records only
 * the minute — *most* gaps are exactly zero, because both messages fall in the
 * same minute. `log10(1 + gap / resolution)` measures the gap in units of what
 * the source can actually resolve, so "same minute" lands at 0 rather than
 * being clamped onto the axis floor with everything else.
 */
export function replyAxis(resolutionMs: number, capMs: number = REPLY_CAP_MS) {
  const span = Math.log10(1 + capMs / resolutionMs);
  return {
    span,
    to(ms: number): number {
      if (!Number.isFinite(ms)) return Number.NaN;
      return Math.log10(1 + Math.max(0, ms) / resolutionMs) / span;
    },
  };
}

/** Bins for the distribution ridge, on the same resolution-aware axis. */
export const DIST_BINS = 40;

/**
 * A recorded gap of two seconds was anything from two up to three. Counted at
 * exactly two, the bins between whole seconds would stay empty and the curve
 * would drop to nothing there, so it is shared over all the bins it may be in.
 */
export function spread(density: Float64Array, gapMs: number, resolutionMs: number, weight: number): void {
  const { to } = replyAxis(resolutionMs, REPLY_CAP_MS);
  const from = Math.min(DIST_BINS - 1, to(gapMs) * DIST_BINS);
  const until = Math.max(from + 1e-9, Math.min(DIST_BINS, to(gapMs + resolutionMs) * DIST_BINS));
  for (let b = Math.floor(from); b < until; b++) {
    density[b] += (weight * (Math.min(until, b + 1) - Math.max(from, b))) / (until - from);
  }
}

/**
 * Fixed buckets that mean the same thing at any source resolution. The first
 * one absorbs everything a txt export cannot separate, so a chart built on
 * these differentiates people even when the median cannot.
 */
export const BUCKET_EDGES = [60_000, 5 * 60_000, 30 * 60_000, REPLY_CAP_MS] as const;
export const BUCKET_LABELS = ["1분 미만", "1–5분", "5–30분", "30분 이상"] as const;

function bucketOf(gapMs: number): number {
  for (let i = 0; i < BUCKET_EDGES.length; i++) if (gapMs < BUCKET_EDGES[i]) return i;
  return BUCKET_EDGES.length - 1;
}

export interface SpeakerReplyStats {
  speaker: number;
  count: number;
  /** ms */
  median: number;
  p25: number;
  p75: number;
  p90: number;
  /** share of replies inside one minute; NaN below `MIN_EVENTS`, like the median */
  within1min: number;
  /** normalised density over DIST_BINS */
  density: Float64Array;
  /** shares over BUCKET_LABELS, summing to 1 */
  buckets: Float64Array;
  /** median by hour of day; NaN where there is too little data */
  byHour: Float64Array;
  /** within-a-minute share by hour of day; NaN where sparse */
  byHourFast: Float64Array;
}

/** Below this a median is noise, so it is reported as unknown instead. */
const MIN_EVENTS = 20;
const MIN_EVENTS_PER_BUCKET = 8;

export interface ReplyReport {
  events: number;
  capMs: number;
  /** Smallest gap the source export can express: 60s for txt, 1s for CSV. */
  resolutionMs: number;
  /**
   * False when the typical reply is faster than the export can measure — on a
   * txt file that is the common case, and it means medians must not be the
   * headline of a chart.
   */
  medianResolvable: boolean;
  perSpeaker: SpeakerReplyStats[];
  overallMedian: number;
  overallWithin1min: number;
  months: number[];
  monthlyOverall: number[];
  /** month → per-speaker median, NaN where sparse */
  monthlyBySpeaker: Float64Array[];
  /** month → per-speaker within-a-minute share, NaN where sparse */
  monthlyFastBySpeaker: Float64Array[];
}

export function analyzeReplies(
  view: View,
  events: ReplyEvents,
  speakerCount: number,
): ReplyReport {
  const resolutionMs = SOURCE_RESOLUTION_MS[view.corpus.format];

  const buckets: number[][] = Array.from({ length: speakerCount }, () => []);
  const hourBuckets: number[][][] = Array.from({ length: speakerCount }, () =>
    Array.from({ length: 24 }, () => [] as number[]),
  );
  const all: number[] = [];

  const monthSet = new Map<number, number>();
  const months: number[] = [];
  const monthRows: number[][][] = [];
  const monthAll: number[][] = [];

  for (let i = 0; i < events.n; i++) {
    const r = events.responder[i];
    const g = events.gapMs[i];
    buckets[r].push(g);
    hourBuckets[r][hourOf(events.ts[i])].push(g);
    all.push(g);

    const m = monthIndex(events.ts[i]);
    let col = monthSet.get(m);
    if (col === undefined) {
      col = months.length;
      monthSet.set(m, col);
      months.push(m);
      monthRows.push(Array.from({ length: speakerCount }, () => [] as number[]));
      monthAll.push([]);
    }
    monthRows[col][r].push(g);
    monthAll[col].push(g);
  }

  const fastShare = (sorted: number[]) => {
    let fast = 0;
    for (const g of sorted) if (g < 60_000) fast++;
    return sorted.length === 0 ? Number.NaN : fast / sorted.length;
  };

  const perSpeaker: SpeakerReplyStats[] = [];
  for (let s = 0; s < speakerCount; s++) {
    const gaps = buckets[s];
    gaps.sort((a, b) => a - b);

    const density = new Float64Array(DIST_BINS);
    for (const g of gaps) spread(density, g, resolutionMs, 1 / gaps.length);

    const share = new Float64Array(BUCKET_LABELS.length);
    for (const g of gaps) share[bucketOf(g)]++;
    if (gaps.length > 0) for (let b = 0; b < share.length; b++) share[b] /= gaps.length;

    const byHour = new Float64Array(24).fill(Number.NaN);
    const byHourFast = new Float64Array(24).fill(Number.NaN);
    for (let h = 0; h < 24; h++) {
      const hb = hourBuckets[s][h];
      if (hb.length < MIN_EVENTS_PER_BUCKET) continue;
      hb.sort((a, b) => a - b);
      byHour[h] = medianSorted(hb);
      byHourFast[h] = fastShare(hb);
    }

    const enough = gaps.length >= MIN_EVENTS;
    perSpeaker.push({
      speaker: s,
      count: gaps.length,
      median: enough ? medianSorted(gaps) : Number.NaN,
      p25: enough ? quantileSorted(gaps, 0.25) : Number.NaN,
      p75: enough ? quantileSorted(gaps, 0.75) : Number.NaN,
      p90: enough ? quantileSorted(gaps, 0.9) : Number.NaN,
      within1min: enough ? fastShare(gaps) : Number.NaN,
      density,
      buckets: share,
      byHour,
      byHourFast,
    });
  }

  // Sort months chronologically and fill calendar gaps, so the trend line does
  // not silently close over a month with no conversation.
  const sortedCols = months.map((m, i) => ({ m, i })).sort((a, b) => a.m - b.m);
  const outMonths: number[] = [];
  const monthlyOverall: number[] = [];
  const monthlyBySpeaker: Float64Array[] = [];
  const monthlyFastBySpeaker: Float64Array[] = [];

  if (sortedCols.length > 0) {
    const first = sortedCols[0].m;
    const last = sortedCols[sortedCols.length - 1].m;
    const colOf = new Map(sortedCols.map((c) => [c.m, c.i]));
    for (let m = first; m <= last; m++) {
      outMonths.push(m);
      const col = colOf.get(m);
      const row = new Float64Array(speakerCount).fill(Number.NaN);
      const fastRow = new Float64Array(speakerCount).fill(Number.NaN);
      if (col === undefined) {
        monthlyOverall.push(Number.NaN);
      } else {
        const allGaps = monthAll[col].slice().sort((a, b) => a - b);
        monthlyOverall.push(
          allGaps.length >= MIN_EVENTS_PER_BUCKET ? medianSorted(allGaps) : Number.NaN,
        );
        for (let s = 0; s < speakerCount; s++) {
          const g = monthRows[col][s];
          if (g.length < MIN_EVENTS_PER_BUCKET) continue;
          g.sort((a, b) => a - b);
          row[s] = medianSorted(g);
          fastRow[s] = fastShare(g);
        }
      }
      monthlyBySpeaker.push(row);
      monthlyFastBySpeaker.push(fastRow);
    }
  }

  all.sort((a, b) => a - b);
  const overallMedian = all.length === 0 ? Number.NaN : medianSorted(all);

  return {
    events: events.n,
    capMs: REPLY_CAP_MS,
    resolutionMs,
    medianResolvable: Number.isFinite(overallMedian) && overallMedian >= resolutionMs,
    perSpeaker,
    overallMedian,
    overallWithin1min: fastShare(all),
    months: outMonths,
    monthlyOverall,
    monthlyBySpeaker,
    monthlyFastBySpeaker,
  };
}

/**
 * `45초`, `3분 20초`, `1시간 5분` — and `1분 미만` when the export's own
 * timestamp resolution cannot tell us any more than that.
 */
export function formatReplyTime(ms: number, resolutionMs: number): string {
  if (!Number.isFinite(ms)) return "—";
  if (ms < resolutionMs) return `${formatDuration(resolutionMs)} 미만`;
  return formatDuration(ms);
}

/** `45초`, `3분 20초`, `1시간 5분` — never a bare millisecond count. */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms)) return "—";
  const total = Math.round(ms / 1000);
  if (total < 60) return `${total}초`;
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (minutes < 60) return seconds === 0 ? `${minutes}분` : `${minutes}분 ${seconds}초`;
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  if (hours < 24) return rem === 0 ? `${hours}시간` : `${hours}시간 ${rem}분`;
  const days = Math.floor(hours / 24);
  return `${days}일 ${hours % 24}시간`;
}
