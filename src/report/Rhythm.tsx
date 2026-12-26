import { useMemo, useState } from "react";
import { sum, WEEKDAY_LABELS, type Report, type TimeReport } from "../analysis";
import { ActivityClock } from "../charts/ActivityClock";
import { CalendarHeatmap } from "../charts/CalendarHeatmap";
import { ColumnChart } from "../charts/ColumnChart";
import { DataRow, DataTable } from "../charts/DataTable";
import { DayColumns } from "../charts/DayColumns";
import { Figure } from "../charts/Figure";
import { HourHeatmap } from "../charts/HourHeatmap";
import { axisPeriods, monthTicks, type AxisPeriod, type Buckets } from "../charts/scale";
import { StackedColumns } from "../charts/StackedColumns";
import { TrendLines } from "../charts/TrendLines";
import { useMeasure } from "../charts/useMeasure";
import { formatCount, formatDay, formatMonth, formatPercent } from "../format";
import { Balance } from "./rhythm/Balance";
import { Months } from "./rhythm/Months";
import { WeekendHours } from "./rhythm/WeekendHours";
import { Pair, Section } from "./Section";
import { othersOf, useSpeakers } from "./useSpeakers";

/** A bucket of the timeline the volume charts can be drawn at. */
interface Grain extends Buckets {
  periods: AxisPeriod[];
  source: Uint32Array;
}

/**
 * Pick the finest bucket whose columns are still wide enough to tell apart.
 * Fixing it by span alone over-smooths on a wide screen.
 */
const MIN_PX_PER_PERIOD = 12;

function chooseGrain(width: number, time: TimeReport): Grain {
  const budget = Math.max(24, Math.floor(width / MIN_PX_PER_PERIOD));
  const [unit, keys, source] =
    time.days.length <= budget
      ? (["day", time.days, time.dailyBySpeaker] as const)
      : time.weeks.length <= budget
        ? (["week", time.weeks, time.weeklyBySpeaker] as const)
        : (["month", time.months, time.monthlyBySpeaker] as const);
  return { unit, keys, source, periods: axisPeriods({ unit, keys }) };
}

/** One colour of the charts: a person, or everyone past the last colour. */
interface Column {
  key: string;
  label: string;
  color: string;
  members: number[];
}

const sumOf = (source: Uint32Array, row: number, column: Column) => column.members.reduce((n, s) => n + source[row + s], 0);

/** Rows of per-speaker figures, folded into one figure per column. */
function project(source: Uint32Array, rows: number, speakers: number, columns: Column[]): Uint32Array {
  const out = new Uint32Array(rows * columns.length);
  for (let p = 0; p < rows; p++) columns.forEach((c, i) => (out[p * columns.length + i] = sumOf(source, p * speakers, c)));
  return out;
}

export function Rhythm({ report }: { report: Report }) {
  const speakers = useSpeakers(report);
  const { time } = report;
  const S = report.speakers.length;

  const [frame, width] = useMeasure<HTMLDivElement>();
  const [volumeFocus, setVolumeFocus] = useState<string | null>(null);
  const [shareFocus, setShareFocus] = useState<string | null>(null);

  const grain = useMemo(() => chooseGrain(width, time), [width, time]);

  // A ninth person joins "그 외" instead of inventing a ninth colour, and still
  // counts towards every total and share.
  const series = useMemo<Column[]>(() => {
    const others = othersOf(report, speakers);
    const own = speakers.map((s) => ({ key: String(s.index), label: s.name, color: s.color, members: [s.index] }));
    return others === null ? own : [...own, { key: "others", ...others }];
  }, [report, speakers]);

  const grainValues = useMemo(
    () => project(grain.source, grain.periods.length, S, series),
    [grain, series, S],
  );

  const ticksFor = (room: number) => monthTicks(grain, room);
  const N = series.length;
  const totals = grain.periods.map((_, p) => series.reduce((sum, _s, i) => sum + grainValues[p * N + i], 0));
  // A share of a handful of messages swings between 0 and 100% and says nothing.
  const enough = Math.min(20, Math.max(1, [...totals].sort((a, b) => a - b)[totals.length >> 1] / 4));
  const linesOf = (value: (p: number, i: number) => number) =>
    series.map((s, i) => ({ ...s, values: grain.periods.map((_, p) => value(p, i)) }));

  const hourBySpeaker = project(time.byHourBySpeaker, 24, S, series);

  const weekdayAverages = WEEKDAY_LABELS.map((label, wd) => ({
    key: label,
    label,
    value: time.weekdayOccurrences[wd] === 0 ? 0 : time.byWeekday[wd] / time.weekdayOccurrences[wd],
    detail: [
      { label: "합계", value: `${formatCount(time.byWeekday[wd])}개` },
      { label: `${label}요일 수`, value: `${time.weekdayOccurrences[wd]}번` },
    ],
  }));
  // Over every day, like the bars: a silent Tuesday counts against both.
  const overallDaily = sum(time.byWeekday) / Math.max(1, time.days.length);

  return (
    <div ref={frame}>
      <Section>
        <Figure
          title="날짜별 메시지"
          views={[
            {
              id: "calendar",
              label: "달력",
              render: () => (
                <CalendarHeatmap
                  days={time.days}
                  counts={time.dailyTotal}
                />
              ),
            },
            {
              id: "bars",
              label: "막대",
              render: () => (
                <DayColumns days={time.days} counts={time.dailyTotal} />
              ),
            },
            {
              id: "table",
              label: "표",
              render: () => (
                <DataTable head={["날짜", "메시지"]}>
                  {time.days
                    .map((day, i) => ({ day, value: time.dailyTotal[i] }))
                    .filter((row) => row.value > 0)
                    .sort((a, b) => b.value - a.value)
                    .slice(0, 40)
                    .map((row) => (
                      <DataRow
                        key={row.day}
                        cells={[formatDay(row.day), formatCount(row.value)]}
                      />
                    ))}
                </DataTable>
              ),
            },
          ]}
        />

        <Pair>
          <Figure title="시간대별 메시지">
            <ActivityClock
              byHour={time.byHour}
              bySpeaker={hourBySpeaker}
              speakers={series}
            />
          </Figure>

          <Figure title="요일별 메시지">
            <ColumnChart
              data={weekdayAverages}
              format={(v) => `${v.toFixed(1)}개`}
              reference={{ value: overallDaily, label: "평균" }}
              highlightKey={WEEKDAY_LABELS[time.busiestWeekday]}
              height={210}
            />
            <div className="mt-6">
              <p className="mb-3 text-sm font-semibold">요일과 시간대</p>
              <HourHeatmap grid={time.weekdayHour} />
            </div>
          </Figure>
        </Pair>

        <WeekendHours time={time} />

        <Figure
          title="기간별 메시지"
          legend={series}
          legendSelection={{ selected: volumeFocus, onSelect: setVolumeFocus }}
          views={[
            {
              id: "bar",
              label: "막대",
              render: () => (
                <StackedColumns
                  periods={grain.periods}
                  ticksFor={ticksFor}
                  series={series}
                  values={grainValues}
                  mode="count"
                  focus={volumeFocus}
                  format={(v) => `${formatCount(v)}개`}
                />
              ),
            },
            {
              id: "line",
              label: "선",
              render: () => (
                <TrendLines
                  periods={grain.periods}
                  ticksFor={ticksFor}
                  series={linesOf((p, i) => grainValues[p * N + i])}
                  focus={volumeFocus}
                  format={(v) => `${formatCount(v)}개`}
                  formatTick={formatCount}
                />
              ),
            },
            {
              id: "table",
              label: "표",
              render: () => (
                <VolumeTable columns={series} time={time} S={S} />
              ),
            },
          ]}
        />

        {grain.periods.length >= 3 && (
          <Figure
            title="기간별 비중"
            legend={series}
            legendSelection={{ selected: shareFocus, onSelect: setShareFocus }}
            views={[
              {
                id: "line",
                label: "선",
                render: () => (
                  <TrendLines
                    periods={grain.periods}
                    ticksFor={ticksFor}
                    series={linesOf((p, i) => (totals[p] < enough ? Number.NaN : grainValues[p * N + i] / totals[p]))}
                    focus={shareFocus}
                    format={(v) => formatPercent(v, 1)}
                    formatTick={(v) => formatPercent(v)}
                  />
                ),
              },
              {
                id: "bar",
                label: "막대",
                render: () => (
                  <StackedColumns
                    periods={grain.periods}
                    ticksFor={ticksFor}
                    series={series}
                    values={grainValues}
                    mode="expand"
                    focus={shareFocus}
                    format={(v) => `${formatCount(v)}개`}
                  />
                ),
              },
              {
                id: "table",
                label: "표",
                render: () => (
                  <DataTable head={["달", ...series.map((s) => s.label)]}>
                    {time.months.map((m, p) => {
                      const row = series.map((c) => sumOf(time.monthlyBySpeaker, p * S, c));
                      const total = sum(row);
                      return (
                        <DataRow
                          key={m}
                          cells={[
                            formatMonth(m),
                            ...row.map((v) => (total === 0 ? "없음" : formatPercent(v / total, 1))),
                          ]}
                        />
                      );
                    })}
                  </DataTable>
                ),
              },
            ]}
          />
        )}
        <Balance report={report} />
        <Months report={report} />
      </Section>
    </div>
  );
}

/** Monthly totals — the finest bucket that still fits a readable table. */
function VolumeTable({ columns, time, S }: { columns: Column[]; time: TimeReport; S: number }) {
  return (
    <DataTable head={["달", "합계", ...columns.map((c) => c.label)]}>
      {time.months.map((m, p) => {
        const row = columns.map((c) => sumOf(time.monthlyBySpeaker, p * S, c));
        return (
          <DataRow
            key={m}
            cells={[formatMonth(m), formatCount(sum(row)), ...row.map((v) => formatCount(v))]}
          />
        );
      })}
    </DataTable>
  );
}
