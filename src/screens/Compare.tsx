import { useEffect, useMemo } from "react";
import type { Report } from "../analysis";
import { formatDuration, formatReplyTime } from "../analysis";
import { DataRow, DataTable, Figure } from "../charts/Figure";
import { Radar, type RadarAxis, type RadarSeries } from "../charts/Radar";
import { RankedBars } from "../charts/RankedBars";
import { seriesColor } from "../charts/palette";
import { Brand } from "../components/Brand";
import { useSession } from "../store/session";

interface Measure {
  key: string;
  label: string;
  /** Higher is "more" on the radar. Reply speed is inverted here, not ranked. */
  value: (r: Report) => number;
  format: (r: Report) => string;
  /**
   * What the bar chart should draw, when that differs from the radar value.
   * Reply speed is 1/median on the radar — as a bar that makes a fast room
   * 300× longer than a slow one and the slow bar vanishes. The bar shows the
   * duration instead, with its own title saying which direction is good.
   */
  barLabel?: string;
  barValue?: (r: Report) => number;
}

const MEASURES: Measure[] = [
  {
    key: "volume",
    label: "메시지",
    value: (r) => r.overview.messages,
    format: (r) => `${r.overview.messages.toLocaleString("ko-KR")}개`,
  },
  {
    key: "speed",
    label: "답장 속도",
    // Not the median, which a txt export rounds to zero in exactly the fastest
    // rooms. The share answered within a minute means the same in every format.
    value: (r) => (Number.isFinite(r.replies.overallWithin1min) ? r.replies.overallWithin1min : 0),
    format: (r) => formatReplyTime(r.replies.overallMedian, r.replies.resolutionMs),
    barLabel: "답장 중앙값 (짧을수록 빠름)",
    barValue: (r) => (Number.isFinite(r.replies.overallMedian) ? r.replies.overallMedian : 0),
  },
  {
    key: "people",
    label: "인원",
    value: (r) => r.overview.speakers,
    format: (r) => `${r.overview.speakers}명`,
  },
  {
    key: "span",
    label: "기간",
    value: (r) => r.overview.spanDays,
    format: (r) => `${r.overview.spanDays.toLocaleString("ko-KR")}일`,
  },
  {
    key: "intensity",
    label: "대화한 날 평균",
    value: (r) => r.overview.perActiveDay,
    format: (r) => `${Math.round(r.overview.perActiveDay).toLocaleString("ko-KR")}개`,
  },
  {
    key: "media",
    label: "사진, 이모티콘",
    // v1's equivalent axis was permanently NaN: the slice feeding it was only
    // ever written by a component that was never mounted.
    value: (r) =>
      r.overview.messages === 0
        ? 0
        : (r.media.total.photo + r.media.total.video + r.media.total.emoticon) /
          r.overview.messages,
    format: (r) =>
      `${(
        ((r.media.total.photo + r.media.total.video + r.media.total.emoticon) /
          Math.max(1, r.overview.messages)) *
        100
      ).toFixed(1)}%`,
  },
];

export function Compare() {
  const rooms = useSession((s) => s.rooms);
  const reports = useSession((s) => s.reports);
  const loadAllReports = useSession((s) => s.loadAllReports);
  const openRoom = useSession((s) => s.openRoom);

  useEffect(() => {
    void loadAllReports();
  }, [loadAllReports, rooms]);

  const loaded = useMemo(
    () => rooms.map((r) => reports[r.roomId]).filter((r): r is Report => r !== undefined),
    [rooms, reports],
  );

  const axes: RadarAxis[] = MEASURES.map((m) => ({
    key: m.key,
    label: m.label,
    format: () => "",
  }));

  const series: RadarSeries[] = useMemo(() => {
    if (loaded.length === 0) return [];
    // Scaled against the highest room on each measure, so the shape carries
    // magnitude rather than order.
    const ceilings = MEASURES.map((m) =>
      Math.max(...loaded.map((r) => m.value(r)), Number.EPSILON),
    );
    return loaded.slice(0, 8).map((report, i) => ({
      key: report.roomId,
      label: report.roomName,
      color: seriesColor(i),
      values: MEASURES.map((m, mi) => m.value(report) / ceilings[mi]),
      raw: MEASURES.map((m) => m.value(report)),
    }));
  }, [loaded]);

  if (rooms.length < 2) return null;

  return (
    <div className="mx-auto max-w-[80rem] px-4 pb-16 pt-6 sm:px-8 sm:pt-9">
      <Brand />
      <h1 className="display mb-10 mt-8 text-[clamp(1.625rem,5vw,2.125rem)]">대화방 비교</h1>

      <div className="space-y-16">
        <Figure
          title="항목별 비교"
          note="항목마다 가장 큰 대화방을 1로 둔 값입니다. 답장 속도는 1분 안에 답한 비율로 견줍니다."
          legend={series.map((s) => ({ label: s.label, color: s.color }))}
          views={[
            { id: "chart", label: "그래프", render: () => <Radar axes={axes} series={series} /> },
            {
              id: "table",
              label: "표",
              render: () => (
                <DataTable head={["대화방", ...MEASURES.map((m) => m.label)]}>
                  {loaded.map((report) => (
                    <DataRow
                      key={report.roomId}
                      cells={[report.roomName, ...MEASURES.map((m) => m.format(report))]}
                    />
                  ))}
                </DataTable>
              ),
            },
          ]}
        />

        <div className="grid gap-12 sm:grid-cols-2 lg:grid-cols-3 lg:gap-14">
          {MEASURES.map((measure) => (
            <Figure key={measure.key} title={measure.barLabel ?? measure.label}>
              <RankedBars
                data={loaded.slice(0, 8).map((report, i) => ({
                  key: report.roomId,
                  label: report.roomName,
                  value: (measure.barValue ?? measure.value)(report),
                  color: seriesColor(i),
                  sub: measure.format(report),
                }))}
                format={() => ""}
              />
            </Figure>
          ))}
        </div>

        <Figure title="대화방별 수치">
            <DataTable
              head={["대화방", "메시지", "인원", "기간", "대화 횟수", "답장 중앙값", "대화 한 번의 길이"]}
            >
              {loaded.map((report) => (
                <DataRow
                  key={report.roomId}
                  cells={[
                    <button
                      key="name"
                      type="button"
                      onClick={() => void openRoom(report.roomId)}
                      className="min-h-11 underline decoration-rule-strong underline-offset-4 hover:decoration-ink"
                    >
                      {report.roomName}
                    </button>,
                    report.overview.messages.toLocaleString("ko-KR"),
                    `${report.overview.speakers}명`,
                    `${report.overview.spanDays.toLocaleString("ko-KR")}일`,
                    report.overview.sessions.toLocaleString("ko-KR"),
                    formatReplyTime(report.replies.overallMedian, report.replies.resolutionMs),
                    formatDuration(report.overview.meanSessionDurationMs),
                  ]}
                />
              ))}
            </DataTable>
        </Figure>
      </div>
    </div>
  );
}
