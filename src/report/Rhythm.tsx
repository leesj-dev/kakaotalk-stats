import { useMemo, useState } from "react";
import type { Report, TimeReport } from "../analysis";
import { balanceOf, dayIndexToParts, formatDay, formatMonth, WEEKDAY_LABELS } from "../analysis";
import { ActivityClock } from "../charts/ActivityClock";
import { CalendarHeatmap } from "../charts/CalendarHeatmap";
import { ColumnChart } from "../charts/ColumnChart";
import { DataRow, DataTable, Figure } from "../charts/Figure";
import { DayColumns } from "../charts/DayColumns";
import { HourHeatmap } from "../charts/HourHeatmap";
import { StackedColumns } from "../charts/StackedColumns";
import { TrendLines } from "../charts/TrendLines";
import { useMeasure } from "../charts/useMeasure";
import { hourName, monthTicks, periodLabel, type Buckets } from "./format";
import { Pair, Section } from "./Section";
import { count, othersOf, pct, useSpeakers } from "./useSpeakers";

/** A bucket of the timeline the volume charts can be drawn at. */
interface Grain extends Buckets {
  periods: Array<{ key: number; label: string }>;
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
  return { unit, keys, source, periods: Array.from(keys, (key, i) => ({ key, label: periodLabel({ unit, keys }, i) })) };
}

/** One colour of the charts: a person, or everyone past the last colour. */
interface Column {
  key: string;
  label: string;
  color: string;
  members: number[];
}

const sumOf = (source: Uint32Array, row: number, column: Column) => column.members.reduce((n, s) => n + source[row + s], 0);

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
  const legend = series;

  const project = (source: Uint32Array, periods: number) => {
    const out = new Uint32Array(periods * series.length);
    for (let p = 0; p < periods; p++) series.forEach((c, i) => (out[p * series.length + i] = sumOf(source, p * S, c)));
    return out;
  };

  const grainValues = useMemo(
    () => project(grain.source, grain.periods.length),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [grain, series, S],
  );

  const ticksFor = (room: number) => monthTicks(grain, room);
  const N = series.length;
  const totals = grain.periods.map((_, p) => series.reduce((sum, _s, i) => sum + grainValues[p * N + i], 0));
  // A share of a handful of messages swings between 0 and 100% and says nothing.
  const enough = Math.min(20, Math.max(1, [...totals].sort((a, b) => a - b)[totals.length >> 1] / 4));
  const linesOf = (value: (p: number, i: number) => number) =>
    series.map((s, i) => ({ ...s, values: grain.periods.map((_, p) => value(p, i)) }));

  const hourBySpeaker = project(time.byHourBySpeaker, 24);

  const weekdayAverages = WEEKDAY_LABELS.map((label, wd) => ({
    key: label,
    label,
    value: time.weekdayOccurrences[wd] === 0 ? 0 : time.byWeekday[wd] / time.weekdayOccurrences[wd],
    detail: [
      { label: "합계", value: `${count(time.byWeekday[wd])}개` },
      { label: `${label}요일 수`, value: `${time.weekdayOccurrences[wd]}번` },
    ],
  }));
  // Over every day, like the bars: a silent Tuesday counts against both.
  const overallDaily = [...time.byWeekday].reduce((a, b) => a + b, 0) / Math.max(1, time.days.length);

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
                        cells={[formatDay(row.day), count(row.value)]}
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
              speakerNames={series.map((s) => s.label)}
              speakerColors={series.map((s) => s.color)}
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
          legend={legend}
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
                  format={(v) => `${count(v)}개`}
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
                  format={(v) => `${count(v)}개`}
                  formatTick={count}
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
            legend={legend}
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
                    format={(v) => pct(v, 1)}
                    formatTick={(v) => pct(v)}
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
                    format={(v) => `${count(v)}개`}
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
                      const total = row.reduce((a, b) => a + b, 0);
                      return (
                        <DataRow
                          key={m}
                          cells={[
                            formatMonth(m),
                            ...row.map((v) => (total === 0 ? "없음" : pct(v / total, 1))),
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

const HOURS = Array.from({ length: 24 }, (_, h) => ({ key: h, label: hourName(h) }));
/** Fewer messages than this on either side draw a jagged line that means nothing. */
const ENOUGH_FOR_HOURS = 50;

/** How a working day and a day off run, as shares so five days compare with two. */
function WeekendHours({ time }: { time: TimeReport }) {
  const kinds = [
    { key: "weekday", label: "평일", color: "var(--c-mark-strong)", days: WEEKDAY_LABELS.flatMap((l, w) => ("토일".includes(l) ? [] : [w])) },
    { key: "weekend", label: "주말", color: "var(--c-ink)", days: WEEKDAY_LABELS.flatMap((l, w) => ("토일".includes(l) ? [w] : [])) },
  ].map((k) => {
    const hours = HOURS.map((_, h) => k.days.reduce((n, w) => n + time.weekdayHour[w * 24 + h], 0));
    const total = hours.reduce((a, b) => a + b, 0);
    const dates = k.days.reduce((n, w) => n + time.weekdayOccurrences[w], 0);
    return { ...k, hours, total, perDay: total / dates, values: hours.map((n) => n / total) };
  });
  if (kinds.some((k) => k.total < ENOUGH_FOR_HOURS)) return null;

  return (
    <Figure
      title="평일과 주말"
      note={`하루 평균은 평일 ${count(Math.round(kinds[0].perDay))}개, 주말 ${count(Math.round(kinds[1].perDay))}개입니다.`}
      legend={kinds.map(({ label, color }) => ({ label, color }))}
      views={[
        {
          id: "line",
          label: "선",
          render: () => (
            <TrendLines
              periods={HOURS}
              ticksFor={(room) => HOURS.filter((h) => h.key % (room < 480 ? 6 : 3) === 0).map((h) => ({ at: h.key / 24, label: `${h.key}시` }))}
              series={kinds}
              format={(v) => pct(v, 1)}
              formatTick={(v) => pct(v)}
              height={240}
            />
          ),
        },
        {
          id: "table",
          label: "표",
          render: () => (
            <DataTable head={["시간", "평일", "주말"]}>
              {HOURS.map((h) => (
                <DataRow key={h.key} cells={[h.label, ...kinds.map((k) => `${pct(k.values[h.key], 1)} (${count(k.hours[h.key])}개)`)]} />
              ))}
            </DataTable>
          ),
        },
      ]}
    />
  );
}

/** Whether everyone talks or a few carry the room, month by month. */
function Balance({ report }: { report: Report }) {
  const { time, overview } = report;
  const S = report.speakers.length;
  const rows = time.months.map((month, m) => {
    const counts = time.monthlyBySpeaker.subarray(m * S, (m + 1) * S);
    const total = counts.reduce((a, b) => a + b, 0);
    // The fewest people who together sent half of it.
    const leaders: number[] = [];
    let sent = 0;
    for (const s of [...counts.keys()].sort((a, b) => counts[b] - counts[a])) {
      if (sent * 2 >= total) break;
      leaders.push(s);
      sent += counts[s];
    }
    return { month, leaders, ...balanceOf(counts) };
  });
  // Two people are already told apart by the share chart.
  if (overview.speakers < 3 || rows.filter((r) => Number.isFinite(r.effective)).length < 3) return null;

  const months: Buckets = { unit: "month", keys: time.months };
  const lines = [
    { key: "active", label: "말한 사람", color: "var(--c-mark-strong)", values: rows.map((r) => (Number.isFinite(r.effective) ? r.active : Number.NaN)) },
    { key: "effective", label: "균등 인원", color: "var(--c-ink)", values: rows.map((r) => r.effective) },
  ];
  return (
    <Figure
      title="참여 균형"
      note="‘균등 인원’은 그 달의 대화가 몇 명이 똑같이 나누어 말한 것과 비슷한지 나타냅니다. 말한 사람 수에 가까우면 모두 고르게 말한 달이고, 훨씬 적으면 몇 명이 이끈 달입니다."
      legend={lines.map(({ label, color }) => ({ label, color }))}
      views={[
        {
          id: "line",
          label: "선",
          render: () => (
            <TrendLines
              periods={rows.map((r, i) => ({ key: r.month, label: periodLabel(months, i) }))}
              ticksFor={(room) => monthTicks(months, room)}
              series={lines}
              format={(v) => `${Number.isInteger(v) ? v : v.toFixed(1)}명`}
              height={240}
            />
          ),
        },
        {
          id: "table",
          label: "표",
          render: () => (
            <DataTable head={["달", "말한 사람", "균등 인원", "메시지의 절반을 보낸 사람"]}>
              {rows
                .filter((r) => Number.isFinite(r.effective))
                .map((r) => (
                  <DataRow key={r.month} cells={[formatMonth(r.month), `${r.active}명`, `${r.effective.toFixed(1)}명`, r.leaders.map((s) => report.speakers[s]).join(", ")]} />
                ))}
            </DataTable>
          ),
        },
      ]}
    />
  );
}

/** Each month in one line: how much, who most, which day, and what about. */
function Months({ report }: { report: Report }) {
  const { time, words } = report;
  const S = report.speakers.length;
  if (time.months.length < 2) return null;

  const rows = time.months.map((month, m) => {
    const bySpeaker = time.monthlyBySpeaker.subarray(m * S, (m + 1) * S);
    const total = bySpeaker.reduce((a, b) => a + b, 0);
    let peak = -1;
    time.days.forEach((day, d) => {
      const at = dayIndexToParts(day);
      if (at.year * 12 + at.month - 1 === month && (peak < 0 || time.dailyTotal[d] > time.dailyTotal[peak])) peak = d;
    });
    return { month, total, top: bySpeaker.indexOf(Math.max(...bySpeaker)), peak, words: words?.monthly.find((w) => w.month === month)?.words ?? [] };
  });
  const most = Math.max(...rows.map((r) => r.total));

  return (
    <Figure title="달별 요약">
      <DataTable head={["달", "메시지", "가장 많이 말한 사람", "가장 많이 말한 날", "그 달의 단어"]}>
        {rows
          .filter((r) => r.total > 0)
          .map((r) => (
            <DataRow
              key={r.month}
              cells={[
                <span key="month" className="whitespace-nowrap font-semibold">{periodLabel({ unit: "month", keys: [r.month] }, 0)}</span>,
                <span key="total" className="flex items-center justify-end gap-2.5 whitespace-nowrap">
                  <span aria-hidden="true" className="hidden h-2.5 rounded-[2px_5px_5px_5px] bg-mark-strong sm:block" style={{ width: `${(r.total / most) * 5}rem` }} />
                  {count(r.total)}개
                </span>,
                `${report.speakers[r.top]} ${pct(time.monthlyBySpeaker[time.months.indexOf(r.month) * S + r.top] / r.total)}`,
                `${dayIndexToParts(time.days[r.peak]).date}일 ${count(time.dailyTotal[r.peak])}개`,
                r.words.length === 0 ? "" : r.words.map((w) => w.word).join(", "),
              ]}
            />
          ))}
      </DataTable>
    </Figure>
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
            cells={[formatMonth(m), count(row.reduce((a, b) => a + b, 0)), ...row.map((v) => count(v))]}
          />
        );
      })}
    </DataTable>
  );
}
