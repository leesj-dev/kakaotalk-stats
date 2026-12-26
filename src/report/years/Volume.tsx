import { dayIndex, dayIndexToParts, monthTotals, runningTotal, type YearsReport } from "../../analysis";
import { DataRow, DataTable } from "../../charts/DataTable";
import { Figure } from "../../charts/Figure";
import type { LegendItem } from "../../charts/Legend";
import type { AxisTick } from "../../charts/scale";
import { TrendLines, type TrendLinesProps } from "../../charts/TrendLines";
import { formatCount, formatMonthDay } from "../../format";
import { changeOf } from "./change";

const MONTHS = Array.from({ length: 12 }, (_, m) => ({ key: m, label: `${m + 1}월` }));
/** Every date of a leap year, so both years share one axis. */
const DATES = Array.from({ length: 366 }, (_, i) => {
  const day = dayIndex(new Date(2024, 0, 1 + i).getTime());
  return { key: i, label: formatMonthDay(day), ...dayIndexToParts(day) };
});

/** Volume over the year: how far ahead or behind, and which months made it so. */
export function Volume({
  data,
  legend,
  lines,
}: {
  data: YearsReport;
  legend: LegendItem[];
  lines: (a: number[], b: number[]) => TrendLinesProps["series"];
}) {
  const { before, after, windows } = data;
  const S = after.speakers.length;
  const months = [monthTotals(before.time, windows.before, S), monthTotals(after.time, windows.after, S)];
  const running = [runningTotal(before.time, windows.before), runningTotal(after.time, windows.after)];

  // Only the part of the year either side reaches.
  const reach = (rows: number[][]) => {
    const seen = rows[0].map((v, i) => Number.isFinite(v) || Number.isFinite(rows[1][i]));
    return [seen.indexOf(true), seen.lastIndexOf(true) + 1] as const;
  };
  const [m0, m1] = reach(months);
  const [d0, d1] = reach(running);

  const monthly = (room: number): AxisTick[] => {
    const step = (m1 - m0) * 38 <= room ? 1 : 2;
    return MONTHS.slice(m0, m1)
      .filter((_, i) => i % step === 0)
      .map((m) => ({ at: (m.key - m0) / (m1 - m0), label: m.label }));
  };
  const daily = (room: number): AxisTick[] => {
    const dates = DATES.slice(d0, d1);
    const starts = dates.filter((d) => d.date === 1);
    // Under two months there are too few firsts to read the axis by.
    if (starts.length < 2) {
      const every = Math.max(1, Math.ceil(dates.length / Math.max(2, Math.floor(room / 76))));
      return dates.filter((_, i) => i % every === 0).map((d) => ({ at: (d.key - d0) / dates.length, label: d.label }));
    }
    const step = starts.length * 38 <= room ? 1 : 2;
    return starts
      .filter((_, i) => i % step === 0)
      .map((d) => ({ at: (d.key - d0) / dates.length, label: `${d.month}월` }));
  };

  const views = [
    {
      id: "running",
      label: "누적",
      render: () => (
        <TrendLines
          periods={DATES.slice(d0, d1)}
          ticksFor={daily}
          series={lines(running[0].slice(d0, d1), running[1].slice(d0, d1))}
          format={(v) => `${formatCount(v)}개`}
          formatTick={formatCount}
        />
      ),
    },
    {
      id: "months",
      label: "달별",
      render: () => (
        <TrendLines
          periods={MONTHS.slice(m0, m1)}
          ticksFor={monthly}
          series={lines(months[0].slice(m0, m1), months[1].slice(m0, m1))}
          format={(v) => `${formatCount(v)}개`}
          formatTick={formatCount}
        />
      ),
    },
    {
      id: "table",
      label: "표",
      render: () => (
        <DataTable head={["달", ...legend.map((l) => l.label), "변화"]}>
          {MONTHS.slice(m0, m1).map((m) => {
            const [a, b] = months.map((row) => row[m.key]);
            const cell = (v: number) => (Number.isFinite(v) ? `${formatCount(v)}개` : "—");
            return <DataRow key={m.key} cells={[m.label, cell(a), cell(b), changeOf(a, b)]} />;
          })}
        </DataTable>
      ),
    },
  ];
  return <Figure title="메시지" legend={legend} views={views} />;
}
