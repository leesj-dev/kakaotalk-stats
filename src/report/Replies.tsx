import { useMemo } from "react";
import { BUCKET_LABELS, type Report } from "../analysis";
import { BucketBars } from "../charts/BucketBars";
import { ColumnChart } from "../charts/ColumnChart";
import { DataRow, DataTable } from "../charts/DataTable";
import { Figure, type FigureView } from "../charts/Figure";
import { RangeDots } from "../charts/RangeDots";
import { RidgeLine } from "../charts/RidgeLine";
import { axisPeriods, monthTicks } from "../charts/scale";
import { TrendLines } from "../charts/TrendLines";
import { formatCount, formatDuration, formatPercent, formatReplyTime } from "../format";
import { Empty, Section, SpeakerHeading } from "./Section";
import { StatTile, TileRow } from "./StatTile";
import { fastestReplier, legendOf, REPLIES_ENOUGH, useSpeakers } from "./useSpeakers";

const MEDIAN_NOTE = "점: 중앙값, 굵은 선: 가운데 50%, 옅은 선: 느린 10%까지";

export function Replies({ report }: { report: Report }) {
  const speakers = useSpeakers(report);
  const { replies } = report;
  const coarse = replies.resolutionMs > 1_000;

  const withData = speakers.filter((s) => replies.bySpeaker[s.index]?.count >= REPLIES_ENOUGH);

  const monthPeriods = useMemo(() => axisPeriods({ unit: "month", keys: replies.months }), [replies.months]);

  const fastest = fastestReplier(report);

  if (replies.events === 0 || withData.length === 0) return <Empty>답장이 부족해 분석할 수 없습니다.</Empty>;

  /*
   * Which quantity leads the charts depends on what the file can measure.
   *
   * A txt export records only the minute, so both timestamps in a fast exchange
   * fall in the same minute and the gap comes out as exactly zero. When most
   * replies are like that, every quantile collapses to zero and a median chart
   * shows identical rows for everybody. The share of replies inside a minute
   * stays well-defined and keeps varying, so that becomes the headline instead.
   */
  const leadWithMedian = replies.medianResolvable;

  const medians: FigureView = {
    id: "range",
    label: "중앙값",
    note: MEDIAN_NOTE,
    render: () => (
      <RangeDots
        data={withData.map((s) => ({ key: String(s.index), label: s.name, color: s.color, ...replies.bySpeaker[s.index] }))}
        capMs={replies.capMs}
        resolutionMs={replies.resolutionMs}
      />
    ),
  };
  const buckets: FigureView = {
    id: "buckets",
    label: "구성",
    render: () => (
      <BucketBars
        buckets={BUCKET_LABELS}
        data={withData.map((s) => ({ key: String(s.index), label: s.name, values: replies.bySpeaker[s.index].buckets }))}
      />
    ),
  };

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
          <StatTile label="답장" value={`${formatCount(replies.events)}번`} />
          <StatTile label="중앙값" value={formatReplyTime(replies.overallMedian, replies.resolutionMs)} />
          <StatTile label="1분 안에 답장" value={formatPercent(replies.overallWithin1min)} />
          <StatTile
            label="가장 빠른 사람"
            value={fastest === null ? "없음" : report.speakers[fastest]}
            note={fastest === null ? undefined : `1분 안에 ${formatPercent(replies.bySpeaker[fastest].within1min)}`}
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
          ...(leadWithMedian ? [medians, buckets] : [buckets, medians]),
          {
            id: "table",
            label: "표",
            render: () => (
              <DataTable
                head={["사람", "중앙값", "빠른 25%", "느린 25%", "느린 10%", "1분 안", "횟수"]}
              >
                {withData.map((s) => {
                  const d = replies.bySpeaker[s.index];
                  return (
                    <DataRow
                      key={s.index}
                      cells={[
                        s.name,
                        formatReplyTime(d.median, replies.resolutionMs),
                        formatReplyTime(d.p25, replies.resolutionMs),
                        formatReplyTime(d.p75, replies.resolutionMs),
                        formatReplyTime(d.p90, replies.resolutionMs),
                        formatPercent(d.within1min),
                        formatCount(d.count),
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
            density: replies.bySpeaker[s.index].density,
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
                  format={(v) => (leadWithMedian ? formatReplyTime(v, replies.resolutionMs) : formatPercent(v))}
                  formatTick={(v) =>
                    leadWithMedian ? formatDuration(Math.round(v / 60_000) * 60_000 || v) : formatPercent(v)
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
                            : formatPercent(replies.monthlyFastBySpeaker[i][s.index]),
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
            const stats = replies.bySpeaker[s.index];
            const source = leadWithMedian ? stats.byHour : stats.byHourFast;
            const columns = Array.from({ length: 24 }, (_, h) => ({
              key: String(h),
              label: h % 6 === 0 ? `${h}` : "",
              value: leadWithMedian ? source[h] / 1000 : source[h],
            }));
            return (
              <div key={s.index}>
                <SpeakerHeading name={s.name} color={s.color} className="mb-3" />
                <ColumnChart
                  data={columns}
                  format={(v) => (leadWithMedian ? formatReplyTime(v * 1000, replies.resolutionMs) : formatPercent(v))}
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
