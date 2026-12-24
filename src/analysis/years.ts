import { isMedia, messageText } from "../parser";
import { DAY_MS, dayIndex, dayIndexToParts } from "./dates";
import type { Report } from "./report";
import type { TimeReport } from "./time";
import type { Range, View } from "./view";
import { foldCounts, logOdds } from "./words";

/**
 * One calendar year set against another.
 *
 * The year still running, and the year a room was opened in, are both cut
 * short. Totals of a whole year against ten months of the next say nothing, so
 * by default both sides cover the same dates.
 */
export interface YearWindows {
  before: Range;
  after: Range;
  /** the two whole years as recorded, cut to nothing but the calendar */
  full: { before: Range; after: Range };
  /** false when the whole years already cover the same dates */
  uneven: boolean;
  /** false when they share no date, so `before` and `after` are the whole years */
  aligned: boolean;
}

export interface YearWord {
  word: string;
  before: number;
  after: number;
}

export interface YearsReport {
  years: [number, number];
  windows: YearWindows;
  before: Report;
  after: Report;
  /** said more, per word spoken, in the later year */
  gained: YearWord[];
  /** said more in the earlier one */
  lost: YearWord[];
}

/** Calendar years a range touches. */
export function yearsOf(range: Range): number[] {
  const from = new Date(range.from).getFullYear();
  const to = new Date(range.to).getFullYear();
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

/** The pair the page opens on, and so the one worth working out beforehand. */
export function latestYears(range: Range): [number, number] | null {
  const years = yearsOf(range);
  return years.length < 2 ? null : [years[years.length - 2], years[years.length - 1]];
}

/** 29 February exists on one side only; the other side stops on the 28th. */
function sameDate(year: number, ts: number): Date {
  const d = new Date(ts);
  const last = new Date(year, d.getMonth() + 1, 0).getDate();
  return new Date(year, d.getMonth(), Math.min(d.getDate(), last));
}

const endOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - 1;

/** `before` is the earlier year. `whole` keeps every recorded day of both. */
export function yearWindows(recorded: Range, before: number, after: number, whole = false): YearWindows {
  const clip = (year: number): Range => ({
    from: Math.max(recorded.from, new Date(year, 0, 1).getTime()),
    to: Math.min(recorded.to, new Date(year + 1, 0, 1).getTime() - 1),
  });
  const full = { before: clip(before), after: clip(after) };

  const cut = (own: Range, other: Range, year: number): Range => ({
    from: Math.max(own.from, sameDate(year, other.from).getTime()),
    to: Math.min(own.to, endOf(sameDate(year, other.to))),
  });
  const a = cut(full.before, full.after, before);
  const b = cut(full.after, full.before, after);

  const day = (ts: number) => slotOf(dayIndex(ts));
  const uneven = day(full.before.from) !== day(full.after.from) || day(full.before.to) !== day(full.after.to);
  const aligned = a.from <= a.to && b.from <= b.to;
  const use = whole || !aligned ? full : { before: a, after: b };
  return { ...use, full, uneven, aligned };
}

/** A date's place in the year, 0–365, the same in leap years and others. */
export function slotOf(day: number): number {
  const { month, date } = dayIndexToParts(day);
  return Math.round((Date.UTC(2024, month - 1, date) - Date.UTC(2024, 0, 1)) / DAY_MS);
}

/** Messages so far on each date of the year; NaN outside the window. */
export function runningTotal(time: TimeReport, window: Range): number[] {
  const out = new Array<number>(366).fill(Number.NaN);
  const from = slotOf(dayIndex(window.from));
  const to = slotOf(dayIndex(window.to));
  const daily = new Float64Array(366);
  time.days.forEach((day, d) => {
    daily[slotOf(day)] += time.dailyTotal[d];
  });
  for (let i = from, sum = 0; i <= to; i++) out[i] = sum += daily[i];
  return out;
}

/** Messages per calendar month; NaN for months the window does not reach. */
export function monthTotals(time: TimeReport, window: Range, speakerCount: number): number[] {
  const out = new Array<number>(12).fill(Number.NaN);
  for (let m = new Date(window.from).getMonth(); m <= new Date(window.to).getMonth(); m++) out[m] = 0;
  time.months.forEach((month, p) => {
    for (let s = 0; s < speakerCount; s++) out[month % 12] += time.monthlyBySpeaker[p * speakerCount + s];
  });
  return out;
}

const WORDS_SHOWN = 14;
const MIN_USES = 8;
const MIN_SCORE = 2.5;
/** A word has to move this much in rate, or a long history makes noise significant. */
const MIN_RATIO = 1.5;

/** Words each year leaned on more than the other, by share of everything said. */
export function wordShifts(
  before: View,
  after: View,
  tokenizer: { nouns(text: string, i: number): readonly string[] },
): { gained: YearWord[]; lost: YearWord[] } {
  const raw = [before, after].map(({ corpus, idx }) => {
    const counts = new Map<string, number>();
    for (const i of idx) {
      if (isMedia(corpus.kind[i])) continue;
      for (const noun of tokenizer.nouns(messageText(corpus, i), i)) counts.set(noun, (counts.get(noun) ?? 0) + 1);
    }
    return counts;
  });
  const both = new Map(raw[0]);
  for (const [word, n] of raw[1]) both.set(word, (both.get(word) ?? 0) + n);

  const { counts: all, display } = foldCounts(both);
  const [a, b] = raw.map((m) => foldCounts(m).counts);
  const sum = (m: Map<string, number>) => [...m.values()].reduce((x, y) => x + y, 0);
  const [saidA, saidB] = [sum(a), sum(b)];
  if (saidA === 0 || saidB === 0) return { gained: [], lost: [] };

  const scored = [...all]
    .filter(([, n]) => n >= MIN_USES)
    .map(([key, n]) => {
      const nb = b.get(key) ?? 0;
      const na = n - nb;
      const [ra, rb] = [na / saidA, nb / saidB];
      return {
        word: display.get(key) ?? key,
        before: na,
        after: nb,
        moved: Math.max(ra, rb) >= MIN_RATIO * Math.min(ra, rb),
        z: logOdds(nb, saidB, n, saidA + saidB),
      };
    })
    .filter((w) => w.moved && Math.abs(w.z) >= MIN_SCORE)
    .sort((x, y) => y.z - x.z);
  const strip = ({ word, before, after }: YearWord): YearWord => ({ word, before, after });
  return {
    gained: scored.filter((w) => w.z > 0).slice(0, WORDS_SHOWN).map(strip),
    lost: scored.filter((w) => w.z < 0).reverse().slice(0, WORDS_SHOWN).map(strip),
  };
}
