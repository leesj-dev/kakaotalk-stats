import { useEffect, useMemo } from "react";
import type { Report } from "../analysis";
import { formatDuration, formatReplyTime } from "../analysis";
import { DataRow, DataTable, Figure } from "../charts/Figure";
import { Radar, type RadarAxis, type RadarSeries } from "../charts/Radar";
import { RankedBars } from "../charts/RankedBars";
import { seriesColor } from "../charts/palette";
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
    label: "카톡 양",
    value: (r) => r.overview.messages,
    format: (r) => `${r.overview.messages.toLocaleString("ko-KR")}건`,
  },
  {
    key: "speed",
    label: "답장 속도",
    // v1 ranked this on raw minutes descending, so the slowest room scored
    // highest on an axis labelled "속도". Inverted here so faster really is more.
    value: (r) =>
      Number.isFinite(r.replies.overallMedian) && r.replies.overallMedian > 0
        ? 1 / r.replies.overallMedian
        : 0,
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
    label: "하루 밀도",
    value: (r) => r.overview.perActiveDay,
    format: (r) => `${Math.round(r.overview.perActiveDay).toLocaleString("ko-KR")}건`,
  },
  {
    key: "media",
    label: "사진·이모티콘",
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
  }, [loadAllReports, rooms.length]);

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

  if (rooms.length < 2) {
    return (
      <div className="mx-auto max-w-[78rem] px-5 py-24 sm:px-8">
        <p className="kicker">채팅방 비교</p>
        <h1 className="display mt-5 text-[clamp(2rem,6vw,3.2rem)]">비교할 방이 하나뿐입니다</h1>
        <p className="mt-5 max-w-[46ch] text-[0.95rem] leading-[1.85] text-ink-2">
          대화 파일을 하나 더 올리면 두 방을 나란히 놓고 볼 수 있습니다.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[78rem] px-5 pb-24 sm:px-8">
      <header className="py-12 sm:py-16">
        <p className="kicker">채팅방 {loaded.length}곳</p>
        <h1 className="display mt-5 text-[clamp(2.4rem,7vw,4rem)]">나란히 놓고 보면</h1>
        <p className="mt-5 max-w-[52ch] text-[0.92rem] leading-[1.85] text-ink-2">
          각 축은 가장 높은 방을 1로 두고 나머지를 그에 견준 값입니다. 순위가 아니라 실제 크기
          차이가 그대로 보입니다.
        </p>
      </header>

      <div className="space-y-16">
        <Figure
          title="여섯 갈래로 본 차이"
          legend={series.map((s) => ({ label: s.label, color: s.color }))}
          views={[
            { id: "chart", label: "그래프", render: () => <Radar axes={axes} series={series} /> },
            {
              id: "table",
              label: "표",
              render: () => (
                <DataTable head={["채팅방", ...MEASURES.map((m) => m.label)]}>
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
                labelWidth="minmax(4rem, 7rem)"
              />
            </Figure>
          ))}
        </div>

        <Figure title="방마다의 숫자">
          <div className="overflow-x-auto">
            <DataTable
              head={["채팅방", "메시지", "인원", "기간", "대화 묶음", "답장 중앙값", "대화 묶음 길이"]}
            >
              {loaded.map((report) => (
                <DataRow
                  key={report.roomId}
                  cells={[
                    <button
                      key="name"
                      type="button"
                      onClick={() => void openRoom(report.roomId)}
                      className="underline decoration-rule-strong underline-offset-4 hover:text-accent"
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
          </div>
        </Figure>
      </div>
    </div>
  );
}
