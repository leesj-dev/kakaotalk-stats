import { useMemo } from "react";
import type { Report } from "../analysis";
import { BUCKET_LABELS, formatDuration, formatMonth, formatReplyTime } from "../analysis";
import { BucketBars } from "../charts/BucketBars";
import { ColumnChart } from "../charts/ColumnChart";
import { DataRow, DataTable, Figure } from "../charts/Figure";
import { RangeDots } from "../charts/RangeDots";
import { RidgeLine } from "../charts/RidgeLine";
import { TrendLines } from "../charts/TrendLines";
import { Section } from "./Section";
import { StatTile, TileRow } from "./StatTile";
import { count, legendOf, pct, useSpeakers } from "./useSpeakers";

const MEDIAN_NOTE =
  "점이 중앙값, 굵은 선은 절반이 들어가는 구간(25–75%), 옅은 선은 느린 10%까지입니다. 가로축은 로그 눈금입니다.";
const BUCKET_NOTE =
  "답장이 어느 구간에 얼마나 몰렸는지의 비율입니다. 중앙값이 서로 같아도 이 구성은 사람마다 다릅니다.";

export function Replies({ report }: { report: Report }) {
  const speakers = useSpeakers(report);
  const { replies } = report;
  const coarse = replies.resolutionMs > 1_000;

  const withData = speakers.filter((s) => replies.perSpeaker[s.index]?.count >= 20);

  const monthPeriods = useMemo(
    () => replies.months.map((m) => ({ key: m, label: formatMonth(m) })),
    [replies.months],
  );

  const fastest = [...withData].sort(
    (a, b) => replies.perSpeaker[b.index].within1min - replies.perSpeaker[a.index].within1min,
  )[0];

  if (replies.events === 0 || withData.length === 0) return null;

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
    <Section
      id="replies"
      numeral="05"
      title="답장"
      lede={`앞사람과 다른 사람이 ${formatDuration(replies.capMs)} 안에 말했을 때만 답장으로 셉니다. 그보다 오래 걸린 말은 답장이 아니라 새 대화의 시작이라고 봤습니다.`}
    >
      <TileRow>
        <StatTile label="답장으로 센 횟수" value={count(replies.events)} unit="번" size="lg" />
        <StatTile
          label="전체 중앙값"
          value={formatReplyTime(replies.overallMedian, replies.resolutionMs)}
          size="lg"
          note="평균이 아니라 중앙값입니다"
        />
        <StatTile
          label="1분 안에 답한 비율"
          value={pct(replies.overallWithin1min)}
          size="lg"
          note="전체 답장 기준"
        />
        <StatTile
          label="가장 빠른 사람"
          value={fastest === undefined ? "—" : fastest.name}
          size="md"
          note={
            fastest === undefined
              ? undefined
              : `1분 내 ${pct(replies.perSpeaker[fastest.index].within1min)}`
          }
        />
        <StatTile
          label="시간 해상도"
          value={coarse ? "1분" : "1초"}
          size="lg"
          note={coarse ? "txt 내보내기는 초를 기록하지 않습니다" : "csv 내보내기"}
        />
      </TileRow>

      {coarse && (
        <p className="-mt-8 max-w-[62ch] rounded-sm border border-rule bg-paper-deep px-4 py-3 text-[0.78rem] leading-relaxed text-ink-2">
          이 파일은 분 단위까지만 기록돼 있어, 같은 분 안에 오간 답장은 모두 0초로 보입니다.
          {leadWithMedian
            ? " 그래서 1분보다 짧은 값은 ‘1분 미만’으로만 적었습니다."
            : " 중앙값만으로는 사람을 가르기 어려워, 아래 그래프는 ‘어느 구간에 얼마나 몰렸는지’를 기준으로 그렸습니다."}{" "}
          초 단위까지 보려면 PC에서 csv로 내보내세요.
        </p>
      )}

      <Figure
        title="보통 얼마나 걸려 답하나"
        views={[
          {
            id: leadWithMedian ? "range" : "buckets",
            label: leadWithMedian ? "중앙값" : "구성",
            note: leadWithMedian ? MEDIAN_NOTE : BUCKET_NOTE,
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
            note: leadWithMedian ? BUCKET_NOTE : MEDIAN_NOTE,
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
            note: "사분위 전부와 답장 횟수입니다.",
            render: () => (
              <DataTable
                head={["사람", "중앙값", "빠른 25%", "느린 25%", "느린 10%", "1분 내", "횟수"]}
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
        note="봉우리가 하나면 늘 비슷한 속도로 답한다는 뜻이고, 둘이면 폰을 보고 있을 때와 아닐 때가 갈린다는 뜻입니다. 중앙값 하나로는 이 차이가 보이지 않습니다."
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
          title={leadWithMedian ? "답장은 빨라졌나, 느려졌나" : "1분 안에 답한 비율의 추이"}
          note={
            leadWithMedian
              ? "달마다의 중앙값입니다. 답장이 8번도 안 되는 달은 선을 끊었습니다 — 없는 관측을 이어 그리지 않기 위해서입니다."
              : "달마다 답장의 몇 %가 1분 안에 나갔는지입니다. 이 파일은 중앙값이 늘 ‘1분 미만’이라 추이가 되지 않아, 같은 것을 비율로 봅니다."
          }
          legend={legendOf(withData)}
          views={[
            {
              id: "chart",
              label: "그래프",
              render: () => (
                <TrendLines
                  periods={monthPeriods}
                  series={trendSeries}
                  scale={leadWithMedian ? "log" : "linear"}
                  format={(v) => (leadWithMedian ? formatDuration(v) : pct(v))}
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
        title="시간대별 답장"
        note={
          leadWithMedian
            ? "시각별 답장 중앙값입니다. 표본이 8건 미만인 시간대는 비워 뒀습니다."
            : "시각별로 1분 안에 답한 비율입니다. 표본이 8건 미만인 시간대는 비워 뒀습니다."
        }
      >
        <div className="grid gap-8 sm:grid-cols-2">
          {withData.slice(0, 4).map((s) => {
            const stats = replies.perSpeaker[s.index];
            const source = leadWithMedian ? stats.byHour : stats.byHourFast;
            const columns = Array.from({ length: 24 }, (_, h) => ({
              key: String(h),
              label: h % 6 === 0 ? `${h}` : "",
              value: Number.isFinite(source[h]) ? (leadWithMedian ? source[h] / 1000 : source[h]) : 0,
            }));
            return (
              <div key={s.index}>
                <p className="mb-3 flex items-center gap-2 text-[0.78rem] font-semibold">
                  <span
                    aria-hidden="true"
                    className="size-2.5 rounded-[2px]"
                    style={{ background: s.color }}
                  />
                  {s.name}
                </p>
                <ColumnChart
                  data={columns}
                  format={(v) => (leadWithMedian ? formatDuration(v * 1000) : pct(v))}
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
