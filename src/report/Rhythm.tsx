import { useMemo, useState } from "react";
import type { Report, TimeReport } from "../analysis";
import { formatDay, formatMonth, WEEKDAY_LABELS } from "../analysis";
import { dayIndexToParts } from "../analysis/dates";
import { ActivityClock } from "../charts/ActivityClock";
import { CalendarHeatmap } from "../charts/CalendarHeatmap";
import { ColumnChart } from "../charts/ColumnChart";
import { DataRow, DataTable, Figure } from "../charts/Figure";
import { HourHeatmap } from "../charts/HourHeatmap";
import { StackedTimeSeries } from "../charts/StackedTimeSeries";
import { useMeasure } from "../charts/useMeasure";
import { Section } from "./Section";
import { count, useSpeakers, type SpeakerView } from "./useSpeakers";

/** A bucket of the timeline the volume charts can be drawn at. */
interface Grain {
  unit: "일" | "주" | "월";
  periods: Array<{ key: number; label: string }>;
  source: Uint32Array;
}

/**
 * Pick the finest bucket the available width can actually draw.
 *
 * Fixing the bucket by span alone over-smooths: three years always collapsed to
 * weeks even on a 1600 px screen, where 1 100 daily points would have fit at
 * more than a pixel each. Aiming for a minimum pixels-per-period instead lets a
 * wide window show the daily texture and a phone fall back to months.
 */
const MIN_PX_PER_PERIOD = 2;

function chooseGrain(width: number, time: TimeReport, S: number): Grain {
  const budget = Math.max(24, Math.floor(width / MIN_PX_PER_PERIOD));

  const day: Grain = {
    unit: "일",
    periods: time.days.map((d) => {
      const { month, date } = dayIndexToParts(d);
      return { key: d, label: `${month}/${date}` };
    }),
    source: time.dailyBySpeaker,
  };
  const week: Grain = {
    unit: "주",
    periods: time.weeks.map((w) => {
      const { month, date } = dayIndexToParts(w);
      return { key: w, label: `${month}/${date}` };
    }),
    source: time.weeklyBySpeaker,
  };
  const month: Grain = {
    unit: "월",
    periods: time.months.map((m) => ({ key: m, label: formatMonth(m) })),
    source: time.monthlyBySpeaker,
  };

  void S;
  if (day.periods.length <= budget) return day;
  if (week.periods.length <= budget) return week;
  return month;
}

export function Rhythm({ report }: { report: Report }) {
  const speakers = useSpeakers(report);
  const { time } = report;
  const S = report.speakers.length;

  const [frame, width] = useMeasure<HTMLDivElement>();
  const [volumeFocus, setVolumeFocus] = useState<string | null>(null);
  const [shareFocus, setShareFocus] = useState<string | null>(null);

  const grain = useMemo(() => chooseGrain(width, time, S), [width, time, S]);

  const series = speakers.map((s) => ({
    key: String(s.index),
    label: s.name,
    color: s.color,
  }));
  const legend = speakers.map((s) => ({
    key: String(s.index),
    label: s.name,
    color: s.color,
  }));

  // Compact the matrix down to the speakers actually on screen, so a ninth
  // person folds away instead of inventing a ninth colour.
  const project = (source: Uint32Array, periods: number) => {
    const out = new Uint32Array(periods * speakers.length);
    for (let p = 0; p < periods; p++) {
      for (let i = 0; i < speakers.length; i++) {
        out[p * speakers.length + i] = source[p * S + speakers[i].index];
      }
    }
    return out;
  };

  const grainValues = useMemo(
    () => project(grain.source, grain.periods.length),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [grain, speakers, S],
  );

  const hourBySpeaker = project(time.byHourBySpeaker, 24);

  const weekdayAverages = WEEKDAY_LABELS.map((label, wd) => ({
    key: label,
    label,
    value: time.weekdayOccurrences[wd] === 0 ? 0 : time.byWeekday[wd] / time.weekdayOccurrences[wd],
    detail: [
      { label: "합계", value: `${count(time.byWeekday[wd])}건` },
      { label: `${label}요일 수`, value: `${time.weekdayOccurrences[wd]}번` },
    ],
  }));
  const overallDaily = time.activeDays === 0 ? 0 : [...time.byWeekday].reduce((a, b) => a + b, 0) / time.activeDays;

  const dailyColumns = time.days.map((day, i) => {
    const { month, date } = dayIndexToParts(day);
    return {
      key: String(day),
      label: time.days.length <= 40 ? `${month}/${date}` : "",
      value: time.dailyTotal[i],
    };
  });

  return (
    <div ref={frame}>
      <Section
        id="rhythm"
        numeral="01"
        title="리듬"
        lede="언제 말이 오갔는지. 요일과 시간대는 따로 봅니다 — 두 축을 한 격자에 겹치면 어느 쪽도 제대로 읽히지 않습니다."
      >
        <Figure
          title="대화가 있었던 날"
          note={`전체 ${count(time.spanDays)}일 중 ${count(time.activeDays)}일에 대화가 있었습니다.`}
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
              label: "그래프",
              render: () => (
                <ColumnChart
                  data={dailyColumns}
                  format={(v) => `${count(v)}건`}
                  height={220}
                  labelFor={(key) => formatDay(Number(key))}
                />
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

        <div className="grid gap-12 lg:grid-cols-[1fr_1.1fr] lg:gap-14">
          <Figure title="하루 중 언제">
            <ActivityClock
              byHour={time.byHour}
              bySpeaker={hourBySpeaker}
              speakerNames={speakers.map((s) => s.name)}
              speakerColors={speakers.map((s) => s.color)}
            />
          </Figure>

          <Figure title="일주일 중 언제">
            <ColumnChart
              data={weekdayAverages}
              format={(v) => `${v.toFixed(1)}건`}
              reference={{ value: overallDaily, label: "전체 평균" }}
              highlightKey={WEEKDAY_LABELS[time.busiestWeekday]}
              height={210}
            />
            <div className="mt-6">
              <p className="mb-3 text-md font-semibold text-ink-2">요일 × 시간대</p>
              <HourHeatmap grid={time.weekdayHour} />
            </div>
          </Figure>
        </div>

        <Figure
          title="대화량의 흐름"
          legend={legend}
          legendSelection={{ selected: volumeFocus, onSelect: setVolumeFocus }}
          views={[
            {
              id: "area",
              label: "영역",
              render: () => (
                <StackedTimeSeries
                  periods={grain.periods}
                  series={series}
                  values={grainValues}
                  mode="count"
                  shape="area"
                  focus={volumeFocus}
                  format={(v) => `${count(v)}건`}
                />
              ),
            },
            {
              id: "bar",
              label: "막대",
              render: () => (
                <StackedTimeSeries
                  periods={grain.periods}
                  series={series}
                  values={grainValues}
                  mode="count"
                  shape="bar"
                  focus={volumeFocus}
                  format={(v) => `${count(v)}건`}
                />
              ),
            },
            {
              id: "table",
              label: "표",
              render: () => (
                <VolumeTable
                  report={report}
                  speakers={speakers}
                  time={time}
                  S={S}
                />
              ),
            },
          ]}
        />

        {grain.periods.length >= 3 && (
          <Figure
            title="말의 지분"
            legend={legend}
            legendSelection={{ selected: shareFocus, onSelect: setShareFocus }}
            views={[
              {
                id: "area",
                label: "영역",
                render: () => (
                  <StackedTimeSeries
                    periods={grain.periods}
                    series={series}
                    values={grainValues}
                    mode="expand"
                    shape="area"
                    focus={shareFocus}
                    format={(v) => `${count(v)}건`}
                  />
                ),
              },
              {
                id: "bar",
                label: "막대",
                render: () => (
                  <StackedTimeSeries
                    periods={grain.periods}
                    series={series}
                    values={grainValues}
                    mode="expand"
                    shape="bar"
                    focus={shareFocus}
                    format={(v) => `${count(v)}건`}
                  />
                ),
              },
              {
                id: "table",
                label: "표",
                render: () => (
                  <DataTable head={["달", ...speakers.map((s) => s.name)]}>
                    {time.months.map((m, p) => {
                      const total = speakers.reduce((sum, s) => sum + time.monthlyBySpeaker[p * S + s.index], 0);
                      return (
                        <DataRow
                          key={m}
                          cells={[
                            formatMonth(m),
                            ...speakers.map((s) => (total === 0 ? "—" : `${((time.monthlyBySpeaker[p * S + s.index] / total) * 100).toFixed(1)}%`)),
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
      </Section>
    </div>
  );
}

/** Monthly totals — the finest bucket that still fits a readable table. */
function VolumeTable({ speakers, time, S }: { report: Report; speakers: SpeakerView[]; time: TimeReport; S: number }) {
  return (
    <DataTable head={["달", "합계", ...speakers.map((s) => s.name)]}>
      {time.months.map((m, p) => {
        const row = speakers.map((s) => time.monthlyBySpeaker[p * S + s.index]);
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
