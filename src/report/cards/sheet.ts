import { dayIndexToParts, weekdayOf } from "../../analysis";
import type { TimeReport } from "../../analysis/time";

/** 0 for silence, otherwise how dark to draw it; undefined outside the record. */
export type Level = number | undefined;

type Days = Pick<TimeReport, "days" | "dailyTotal">;

/** Ranked, not proportional: one wild day would wash out all the others. */
function leveller(values: number[]): (v: number | undefined) => Level {
  const ranked = values.filter((v) => v > 0).sort((a, b) => a - b);
  const at = new Map(ranked.map((v, i) => [v, i])); // the last of equals
  return (v) => (v === undefined || v === 0 ? v : 0.16 + 0.84 * ((at.get(v) ?? 0) / Math.max(1, ranked.length - 1)));
}

export interface CoverMonth {
  year: number;
  month: number;
  /** blanks before the 1st in a week that starts on Monday */
  lead: number;
  /** by date */
  levels: Level[];
}

export function coverMonths({ days, dailyTotal }: Days): CoverMonth[] {
  const level = leveller([...dailyTotal]);
  const out: CoverMonth[] = [];
  days.forEach((day, d) => {
    const { year, month, date } = dayIndexToParts(day);
    let last = out[out.length - 1];
    if (last === undefined || last.year !== year || last.month !== month) {
      last = {
        year,
        month,
        lead: weekdayOf(day - date + 1),
        levels: new Array<Level>(new Date(year, month, 0).getDate()).fill(undefined),
      };
      out.push(last);
    }
    last.levels[date - 1] = level(dailyTotal[d]);
  });
  return out;
}

/** Beyond this many years a month is one cell rather than its weeks. */
const YEARS_BY_WEEK = 6;

/** Each year's twelve months, each month its weeks counted from the 1st. */
export function coverYears({ days, dailyTotal }: Days): Array<{ year: number; months: Level[][] }> {
  if (days.length === 0) return [];
  const first = dayIndexToParts(days[0]).year;
  const count = dayIndexToParts(days[days.length - 1]).year - first + 1;
  const parts = count <= YEARS_BY_WEEK ? 5 : 1;
  // By the day: a month's last cell holds two or three dates and would always look quiet.
  const cells = Array.from({ length: count * 12 * parts }, () => ({ sum: 0, days: 0 }));
  days.forEach((day, d) => {
    const { year, month, date } = dayIndexToParts(day);
    const at = ((year - first) * 12 + month - 1) * parts + (parts === 1 ? 0 : Math.floor((date - 1) / 7));
    cells[at].sum += dailyTotal[d];
    cells[at].days++;
  });
  const means = cells.map((c) => (c.days === 0 ? undefined : c.sum / c.days));
  const level = leveller(means.filter((v) => v !== undefined));
  return Array.from({ length: count }, (_, y) => ({
    year: first + y,
    months: Array.from({ length: 12 }, (_, m) =>
      means.slice((y * 12 + m) * parts, (y * 12 + m + 1) * parts).map(level),
    ),
  }));
}
