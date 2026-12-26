import { dayIndexToParts, type Report } from "../analysis";
import { CalendarHeatmap } from "../charts/CalendarHeatmap";
import { ColumnChart } from "../charts/ColumnChart";
import { DataRow, DataTable } from "../charts/DataTable";
import { Figure } from "../charts/Figure";
import { RankedBars } from "../charts/RankedBars";
import { formatCount, formatLongDay, formatMonthDay, formatPercent, formatReplyTime } from "../format";
import { BuzzLegend, BuzzTimeline } from "./BuzzTimeline";
import { titleEach } from "./person";
import { RecordGrid } from "./Records";
import { recordsOf } from "./roomRecords";
import { Pair, Section } from "./Section";
import { StatTile } from "./StatTile";
import { TitleList } from "./TitleList";
import { laughterLetters, pictureCount } from "./totals";
import { useSpeakers } from "./useSpeakers";

export function Overview({
  report,
  onSelectWord,
  onOpenCards,
}: {
  report: Report;
  onSelectWord: (word: string) => void;
  onOpenCards: () => void;
}) {
  const { overview, time, media, moments, buzz } = report;
  const speakers = useSpeakers(report);
  const peakHour = [...time.byHour].indexOf(Math.max(...time.byHour));
  const peak = time.peakDay;
  const sameYear = dayIndexToParts(time.days[0] ?? 0).year === dayIndexToParts(time.days.at(-1) ?? 0).year;

  const letters = laughterLetters(report);
  const pictures = pictureCount(report);
  const tiles = [
    { label: "메시지", value: `${formatCount(overview.messages)}개` },
    { label: "글자 수", value: `${formatCount(overview.characters)}자` },
    {
      label: "대화한 날",
      value: `${formatCount(overview.activeDays)}일`,
      note:
        overview.spanDays === 0
          ? undefined
          : `${formatCount(overview.spanDays)}일의 ${Math.floor((overview.activeDays / overview.spanDays) * 100)}%`,
    },
    { label: "대화한 날 평균", value: `${formatCount(Math.round(overview.perActiveDay))}개` },
    {
      label: "나눈 대화",
      value: `${formatCount(overview.sessions)}번`,
      note: `한 번에 평균 ${formatCount(Math.round(overview.meanSessionLength))}개`,
    },
    {
      label: "답장 중앙값",
      value: formatReplyTime(report.replies.overallMedian, report.replies.resolutionMs),
      note: `1분 안에 ${formatPercent(report.replies.overallWithin1min)}`,
    },
    { label: "ㅋ, ㅎ", value: `${formatCount(letters)}자` },
    { label: "사진, 동영상", value: `${formatCount(pictures)}개` },
    { label: "이모티콘", value: `${formatCount(media.total.emoticon)}개` },
    { label: "통화", value: `${formatCount(moments.calls.total)}번` },
    { label: "링크", value: `${formatCount(media.total.link)}개` },
  ]
    // The first seven always; the rest only where there is something to report.
    .filter((t, i) => i < 7 || !/^0[개번]$/.test(t.value))
    .slice(0, 10);

  return (
    <Section>
      <div className="grid gap-x-12 gap-y-9 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <dl className="grid grid-cols-2 lg:order-last content-start gap-x-4 gap-y-6">
          {tiles.map((t) => (
            <StatTile key={t.label} {...t} />
          ))}
        </dl>
        <Figure
          title="사람별 메시지"
          views={[
            {
              id: "chart",
              label: "그래프",
              render: () => (
                <RankedBars
                  large
                  data={speakers.map((s) => ({
                    key: String(s.index),
                    label: s.name,
                    value: report.traits[s.index].messages,
                    color: s.color,
                    sub: formatPercent(report.traits[s.index].share, 1),
                  }))}
                  format={(v) => `${formatCount(v)}개`}
                />
              ),
            },
            {
              id: "table",
              label: "표",
              render: () => (
                <DataTable head={["이름", "메시지", "비율", "평균 길이"]}>
                  {speakers.map((s) => {
                    const t = report.traits[s.index];
                    return (
                      <DataRow
                        key={s.index}
                        cells={[
                          s.name,
                          formatCount(t.messages),
                          formatPercent(t.share, 1),
                          `${t.meanLength.toFixed(1)}자`,
                        ]}
                      />
                    );
                  })}
                </DataTable>
              ),
            },
          ]}
        />
      </div>

      <Pair>
        <Figure
          title="날짜별 메시지"
          aside={
            peak !== null &&
            `최다 ${(sameYear ? formatMonthDay : formatLongDay)(peak.day)} ${formatCount(peak.count)}개`
          }
        >
          <CalendarHeatmap days={time.days} counts={time.dailyTotal} />
        </Figure>
        <Figure title="시간대별 메시지" aside={overview.messages > 0 && `최다 ${peakHour}시`}>
          <ColumnChart
            data={Array.from(time.byHour, (value, h) => ({
              key: String(h),
              label: h % 6 === 0 ? `${h}시` : "",
              value,
            }))}
            format={(v) => `${formatCount(v)}개`}
            labelFor={(key) => `${key}시`}
            highlightKey={String(peakHour)}
          />
        </Figure>
      </Pair>

      {overview.messages > 0 && (
        <Figure title="최고 기록">
          <RecordGrid items={recordsOf(report).slice(0, 6)} />
        </Figure>
      )}

      {report.titles.length > 0 && (
        <Figure title="칭호">
          <TitleList report={report} titles={titleEach(report, 6)} />
        </Figure>
      )}

      {buzz !== null && (
        <Figure title="유행어" aside={buzz.periods !== null && <BuzzLegend buzz={buzz} />}>
          <BuzzTimeline buzz={buzz} onSelect={onSelectWord} />
        </Figure>
      )}

      <button type="button" onClick={onOpenCards} className="btn btn-now min-h-13 w-full text-[1.0625rem] lg:hidden">
        결산 카드 만들기
      </button>

      {report.skippedLines > 20 && (
        <p className="text-sm text-ink-3">읽지 못한 줄 {formatCount(report.skippedLines)}개</p>
      )}
    </Section>
  );
}
