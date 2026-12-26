import type { ReactNode } from "react";
import { monthIndexToParts, type Report } from "../analysis";
import { ColumnChart } from "../charts/ColumnChart";
import { DataRow, DataTable } from "../charts/DataTable";
import { Figure } from "../charts/Figure";
import { RankedBars } from "../charts/RankedBars";
import { formatCount, formatMonth } from "../format";
import { Pair } from "./Section";
import { barsOf, useSpeakers } from "./useSpeakers";

/** From August 2025 a message could be taken back for a day, no longer five minutes. */
const LONGER_WINDOW = 2025 * 12 + 7;

/** What was sent besides words, and what was taken back. */
export function Media({ report }: { report: Report }) {
  const speakers = useSpeakers(report);
  const { media, time } = report;
  const group = speakers.length >= 2;

  const kinds = [
    { label: "사진", value: media.items.photo, unit: "장", by: media.photoItems },
    { label: "동영상", value: media.items.video, unit: "개", by: media.videoItems },
    { label: "이모티콘", value: media.total.emoticon, unit: "개", by: media.emoticon },
    { label: "링크", value: media.total.link, unit: "개", by: media.link },
    { label: "파일", value: media.total.file, unit: "개", by: media.file },
    { label: "음성", value: media.total.voice, unit: "개", by: media.voice },
  ].filter((k) => k.value > 0);

  const people = (values: ArrayLike<number>, unit: string) => (
    <RankedBars
      data={barsOf(speakers, values)
        .filter((d) => d.value > 0)
        .sort((a, b) => b.value - a.value)}
      format={(v) => `${formatCount(v)}${unit}`}
    />
  );

  const figures: ReactNode[] = [];
  if (kinds.length > 0) {
    figures.push(
      <Figure
        key="kinds"
        title="사진, 이모티콘, 링크"
        views={[
          {
            id: "chart",
            label: "그래프",
            render: () => (
              <RankedBars
                data={kinds.map((k) => ({ key: k.label, label: k.label, value: k.value }))}
                format={(v) => formatCount(v)}
              />
            ),
          },
          {
            id: "table",
            label: "사람별",
            render: () => (
              <DataTable head={["이름", ...kinds.map((k) => k.label)]}>
                {speakers.map((s) => (
                  <DataRow key={s.index} cells={[s.name, ...kinds.map((k) => formatCount(k.by[s.index]))]} />
                ))}
              </DataTable>
            ),
          },
        ]}
      />,
    );
  }
  if (group && media.items.photo > 0) {
    figures.push(
      <Figure key="photos" title="사람별 사진">
        {people(media.photoItems, "장")}
      </Figure>,
    );
  }
  if (media.fileTypes.length > 0) {
    figures.push(
      <Figure key="types" title="파일 종류">
        <RankedBars
          data={media.fileTypes.map((t) => ({ key: t.label, label: t.label, value: t.count }))}
          format={(v) => `${formatCount(v)}개`}
        />
      </Figure>,
    );
    if (group)
      figures.push(
        <Figure key="files" title="사람별 파일">
          {people(media.file, "개")}
        </Figure>,
      );
  }

  const rows: ReactNode[] = [];
  for (let i = 0; i < figures.length; i += 2) rows.push(<Pair key={i}>{figures.slice(i, i + 2)}</Pair>);

  const deletions = media.deletedByMonth;
  const from = Math.min(time.months[0] ?? Infinity, deletions[0]?.month ?? Infinity);
  const to = Math.max(time.months.at(-1) ?? -Infinity, deletions.at(-1)?.month ?? -Infinity);
  const perMonth = new Map(deletions.map((d) => [d.month, d.count]));
  const months = deletions.length === 0 ? [] : Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const label = (m: number) => {
    const { year, month } = monthIndexToParts(m);
    if (months.length <= 12) return `${month}월`;
    return month === 1 ? `${year}년` : "";
  };
  return (
    <>
      {rows}
      {months.length > 0 && (
        <Figure
          title="삭제된 메시지"
          aside={`모두 ${formatCount(media.total.deleted)}개`}
          note={
            from < LONGER_WINDOW && to >= LONGER_WINDOW
              ? "2025년 8월부터 메시지를 지울 수 있는 시간이 5분에서 24시간으로 늘었습니다."
              : undefined
          }
        >
          <ColumnChart
            data={months.map((m) => ({ key: String(m), label: label(m), value: perMonth.get(m) ?? 0 }))}
            format={(v) => `${formatCount(v)}개`}
            labelFor={(key) => formatMonth(Number(key))}
          />
        </Figure>
      )}
    </>
  );
}
