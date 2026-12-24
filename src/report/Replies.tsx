import { useMemo } from "react";
import type { Report } from "../analysis";
import { BUCKET_LABELS, formatDuration, formatReplyTime } from "../analysis";
import { BucketBars } from "../charts/BucketBars";
import { ColumnChart } from "../charts/ColumnChart";
import { DataRow, DataTable, Figure } from "../charts/Figure";
import { RangeDots } from "../charts/RangeDots";
import { RidgeLine } from "../charts/RidgeLine";
import { TrendLines } from "../charts/TrendLines";
import { monthTicks, periodLabel } from "./format";
import { Empty, Section } from "./Section";
import { StatTile, TileRow } from "./StatTile";
import { count, fastestReplier, legendOf, pct, REPLIES_ENOUGH, useSpeakers } from "./useSpeakers";

const MEDIAN_NOTE = "점: 중앙값, 굵은 선: 가운데 50%, 옅은 선: 느린 10%까지";

export function Replies({ report }: { report: Report }) {
  const speakers = useSpeakers(report);
  const { replies } = report;
  const coarse = replies.resolutionMs > 1_000;

  const withData = speakers.filter((s) => replies.perSpeaker[s.index]?.count >= REPLIES_ENOUGH);

  const monthPeriods = useMemo(
    () => replies.months.map((key, i) => ({ key, label: periodLabel({ unit: "month", keys: replies.months }, i) })),
    [replies.months],
  );

  const fastest = fastestReplier(report);

  if (replies.events === 0 || withData.length === 0) return <Empty>답장이 부족해 분석할 수 없습니다.</Empty>;

  /*
   * Which quantity leads the charts depends on what the file can measure.
   *
   * A txt export records only the minute, so both timestamps in a fast exchange
   * fall in the same minute and the gap comes out as exactly zero. When most
   * replies are like that, every quantile collapses to zero and a median chart
   * shows four identical rows — which is what "답장이 고장났다" looked like.
   * The share of replies inside a minute stays well-defined and keeps varying,
   * so that becomes the headline instead.
   */
  const leadWithMedian = replies.medianResolvable;

  const trendSeries = withData.map((s) => ({
    key: String(s.index),
    label: s.name,
    color: s.color,
    values: (leadWithMedian ? replies.monthlyBySpeaker : replies.monthlyFastBySpeaker).map(
      (row) => row[s.index],
    ),
  }));

  return (
    <Section>
      <div className="space-y-5">
      <TileRow>
        <StatTile label="답장" value={`${count(replies.events)}번`} />
        <StatTile label="중앙값" value={formatReplyTime(replies.overallMedian, replies.resolutionMs)} />
        <StatTile label="1분 안에 답장" value={pct(replies.overallWithin1min)} />
        <StatTile
          label="가장 빠른 사람"
          value={fastest === null ? "없음" : report.speakers[fastest]}
          note={fastest === null ? undefined : `1분 안에 ${pct(replies.perSpeaker[fastest].within1min)}`}
        />
      </TileRow>

      <p className="text-sm text-ink-3">
        {formatDuration(replies.capMs)} 안에 온 다른 사람의 메시지를 답장으로 셉니다.
        {coarse && " 이 파일에는 초가 없어 1분보다 짧은 답장은 구분되지 않습니다. macOS에서 csv로 내보내면 초 단위로 분석합니다."}
      </p>
      </div>

      <Figure
        title="사람별 답장 시간"
        views={[
          {
            id: leadWithMedian ? "range" : "buckets",
            label: leadWithMedian ? "중앙값" : "구성",
            note: leadWithMedian ? MEDIAN_NOTE : undefined,
            render: () =>
              leadWithMedian ? (
                <RangeDots
                  data={withData.map((s) => ({
                    key: String(s.index),
                    label: s.name,
                    color: s.color,
                    ...replies.perSpeaker[s.index],
                  }))}
                  capMs={replies.capMs}
                  resolutionMs={replies.resolutionMs}
                />
              ) : (
                <BucketBars
                  buckets={BUCKET_LABELS}
                  data={withData.map((s) => ({
                    key: String(s.index),
                    label: s.name,
                    values: replies.perSpeaker[s.index].buckets,
                    count: replies.perSpeaker[s.index].count,
                  }))}
                />
              ),
          },
          {
            id: leadWithMedian ? "buckets" : "range",
            label: leadWithMedian ? "구성" : "중앙값",
            note: leadWithMedian ? undefined : MEDIAN_NOTE,
            render: () =>
              leadWithMedian ? (
                <BucketBars
                  buckets={BUCKET_LABELS}
                  data={withData.map((s) => ({
                    key: String(s.index),
                    label: s.name,
                    values: replies.perSpeaker[s.index].buckets,
                    count: replies.perSpeaker[s.index].count,
                  }))}
                />
              ) : (
                <RangeDots
                  data={withData.map((s) => ({
                    key: String(s.index),
                    label: s.name,
                    color: s.color,
                    ...replies.perSpeaker[s.index],
                  }))}
                  capMs={replies.capMs}
                  resolutionMs={replies.resolutionMs}
                />
              ),
          },
          {
            id: "table",
            label: "표",
            render: () => (
              <DataTable
                head={["사람", "중앙값", "빠른 25%", "느린 25%", "느린 10%", "1분 안", "횟수"]}
              >
                {withData.map((s) => {
                  const d = replies.perSpeaker[s.index];
                  return (
                    <DataRow
                      key={s.index}
                      cells={[
                        s.name,
                        formatReplyTime(d.median, replies.resolutionMs),
                        formatReplyTime(d.p25, replies.resolutionMs),
                        formatReplyTime(d.p75, replies.resolutionMs),
                        formatReplyTime(d.p90, replies.resolutionMs),
                        pct(d.within1min),
                        count(d.count),
                      ]}
                    />
                  );
                })}
              </DataTable>
            ),
          },
        ]}
      />

      <Figure
        title="답장 시간의 분포"
        legend={legendOf(withData)}
      >
        <RidgeLine
          capMs={replies.capMs}
          resolutionMs={replies.resolutionMs}
          data={withData.map((s) => ({
            key: String(s.index),
            label: s.name,
            color: s.color,
            density: replies.perSpeaker[s.index].density,
            count: replies.perSpeaker[s.index].count,
          }))}
        />
      </Figure>

      {monthPeriods.length >= 3 && (
        <Figure
          title={leadWithMedian ? "월별 답장 중앙값" : "월별 1분 안에 답장"}
          legend={legendOf(withData)}
          views={[
            {
              id: "chart",
              label: "그래프",
              render: () => (
                <TrendLines
                  periods={monthPeriods}
                  ticksFor={(room) => monthTicks({ unit: "month", keys: replies.months }, room)}
                  series={trendSeries}
                  ascending={leadWithMedian}
                  scale={leadWithMedian ? "log" : "linear"}
                  format={(v) => (leadWithMedian ? formatReplyTime(v, replies.resolutionMs) : pct(v))}
                  formatTick={(v) =>
                    leadWithMedian ? formatDuration(Math.round(v / 60_000) * 60_000 || v) : pct(v)
                  }
                />
              ),
            },
            {
              id: "table",
              label: "표",
              render: () => (
                <DataTable head={["달", ...withData.map((s) => s.name)]}>
                  {monthPeriods.map((p, i) => (
                    <DataRow
                      key={p.key}
                      cells={[
                        p.label,
                        ...withData.map((s) =>
                          leadWithMedian
                            ? formatReplyTime(
                                replies.monthlyBySpeaker[i][s.index],
                                replies.resolutionMs,
                              )
                            : pct(replies.monthlyFastBySpeaker[i][s.index]),
                        ),
                      ]}
                    />
                  ))}
                </DataTable>
              ),
            },
          ]}
        />
      )}

      <Figure
        title={leadWithMedian ? "시간대별 답장 중앙값" : "시간대별 1분 안에 답장"}
        note="답장이 8번보다 적은 시간대는 비워 둡니다."
      >
        <div className="grid gap-8 sm:grid-cols-2">
          {withData.slice(0, 4).map((s) => {
            const stats = replies.perSpeaker[s.index];
            const source = leadWithMedian ? stats.byHour : stats.byHourFast;
            const columns = Array.from({ length: 24 }, (_, h) => ({
              key: String(h),
              label: h % 6 === 0 ? `${h}` : "",
              value: leadWithMedian ? source[h] / 1000 : source[h],
            }));
            return (
              <div key={s.index}>
                <p className="mb-3 flex items-center gap-2 text-sm font-semibold">
                  <span
                    aria-hidden="true"
                    className="size-2.5 rounded-[3px]"
                    style={{ background: s.color }}
                  />
                  {s.name}
                </p>
                <ColumnChart
                  data={columns}
                  format={(v) => (leadWithMedian ? formatReplyTime(v * 1000, replies.resolutionMs) : pct(v))}
                  labelFor={(key) => `${key}시`}
                  height={130}
                  color={s.color}
                />
              </div>
            );
          })}
        </div>
      </Figure>
    </Section>
  );
}
