import type { ReactNode } from "react";
import { dayIndex, type Report } from "../analysis";
import { DataRow, DataTable } from "../charts/DataTable";
import { Figure } from "../charts/Figure";
import { RankedBars } from "../charts/RankedBars";
import { formatClock, formatCount, formatDuration, formatLongDay, formatPercent, wholeMinutes } from "../format";
import { Chronicle } from "./Chronicle";
import { formatDays } from "./measures";
import { Media } from "./Media";
import { recordsOf, stretchDates, stretchDays, type RecordItem } from "./roomRecords";
import { Empty, Pair, Section } from "./Section";
import { StatTile, TileRow } from "./StatTile";
import { barsOf, useSpeakers } from "./useSpeakers";

export function RecordGrid({ items }: { items: RecordItem[] }) {
  return (
    <dl className="grid gap-x-10 sm:grid-cols-2">
      {items.map((r) => (
        <div key={r.term} className="flex items-start justify-between gap-6 border-b border-rule py-4">
          <dt className="min-w-0">
            <span className="font-semibold">{r.term}</span>
            {r.detail !== undefined && <span className="mt-0.5 block text-sm text-ink-3">{r.detail}</span>}
            {r.quote !== undefined && <span className="mt-1.5 line-clamp-2 text-sm text-ink-2">‘{r.quote}’</span>}
          </dt>
          <dd className="display shrink-0 whitespace-nowrap text-xl">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Records({ report }: { report: Report }) {
  const speakers = useSpeakers(report);
  const { moments: m, time, overview } = report;
  if (overview.messages === 0) return <Empty>메시지가 없습니다.</Empty>;

  const bars = (values: ArrayLike<number>, format: (v: number) => string, sub?: (v: number) => string): ReactNode => (
    <RankedBars data={barsOf(speakers, values).map((bar) => ({ ...bar, sub: sub?.(bar.value) }))} format={format} />
  );
  const times = (v: number) => `${formatCount(v)}번`;
  const group = speakers.length >= 2;

  return (
    <Section>
      {m.first !== null && (
        <Figure title="첫 메시지" aside={`${formatLongDay(dayIndex(m.first.ts))} ${formatClock(m.first.ts)}`}>
          <p className="mb-1.5 text-sm text-ink-2">{report.speakers[m.first.speaker]}</p>
          <p className="bubble w-fit max-w-full bg-paper-deep px-5 py-3.5 text-[1.1875rem] font-semibold">
            {m.first.text}
          </p>
        </Figure>
      )}

      <Figure title="최고 기록">
        <RecordGrid items={recordsOf(report)} />
      </Figure>

      <Chronicle report={report} />

      {m.milestones.length > 0 && (
        <Figure title="몇 번째 메시지">
          <ol className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-3">
            {m.milestones.map((x) => (
              <li key={x.n} className="rounded-2xl bg-paper-deep px-5 py-4">
                <p className="display text-xl">{formatCount(x.n)}번째</p>
                <p className="mt-1 truncate text-sm">{report.speakers[x.speaker]}</p>
                <p className="text-sm text-ink-3">{formatLongDay(dayIndex(x.ts))}</p>
              </li>
            ))}
          </ol>
        </Figure>
      )}

      {group && (
        <Pair>
          <Figure
            title="출석"
            note={`대화가 있던 ${formatCount(time.activeDays)}일 가운데 말한 날입니다.`}
            views={[
              {
                id: "chart",
                label: "그래프",
                render: () =>
                  bars(
                    m.attendance.map((a) => a.days),
                    formatDays,
                    (v) => formatPercent(v / time.activeDays),
                  ),
              },
              {
                id: "table",
                label: "표",
                render: () => (
                  <DataTable head={["이름", "말한 날", "연속", "가장 오래 비운 기간"]}>
                    {speakers.map((s) => {
                      const a = m.attendance[s.index];
                      return (
                        <DataRow
                          key={s.index}
                          cells={[
                            s.name,
                            formatDays(a.days),
                            stretchDays(a.streak),
                            a.absence === null ? "없음" : `${stretchDays(a.absence)} (${stretchDates(a.absence)})`,
                          ]}
                        />
                      );
                    })}
                  </DataTable>
                ),
              },
            ]}
          />
          <Figure title="하루의 주인공" note="그날 메시지를 가장 많이 보낸 날의 수입니다.">
            {bars(m.dayTops, formatDays)}
          </Figure>
        </Pair>
      )}

      {group && (
        <Pair>
          <Figure title="하루의 첫마디" note="오전 5시부터 다음 날 오전 5시까지를 하루로 봅니다.">
            {bars(m.dayFirsts, formatDays)}
          </Figure>
          <Figure title="하루의 끝마디">{bars(m.dayLasts, formatDays)}</Figure>
        </Pair>
      )}

      {(m.lateNights.some((v) => v > 0) || m.echoes.chains > 0) && (
        <Pair>
          {m.lateNights.some((v) => v > 0) && (
            <Figure title="깨어 있던 새벽" note="오전 2시부터 5시 사이에 메시지를 보낸 날의 수입니다.">
              {bars(m.lateNights, formatDays)}
            </Figure>
          )}
          {m.echoes.chains > 0 && (
            <Figure
              title="따라 말하기"
              note={`다른 사람이 똑같은 말을 바로 이어 보낸 일이 ${formatCount(m.echoes.chains)}번 있었습니다. 웃음은 뺐습니다.`}
            >
              {bars(m.echoes.joined, times)}
              {m.echoes.longest !== null && (
                <p className="mt-5 text-sm text-ink-2">
                  가장 길게 이어진 말은 {m.echoes.longest.people}명이 보낸{" "}
                  <strong className="font-semibold text-ink">‘{m.echoes.longest.text}’</strong>입니다.
                </p>
              )}
            </Figure>
          )}
        </Pair>
      )}

      {m.calls.total + m.calls.missed > 0 && (
        <Figure title="통화">
          <TileRow>
            <StatTile label="건 횟수" value={times(m.calls.total)} />
            {m.calls.totalMs > 0 && (
              <StatTile label="통화 시간" value={formatDuration(wholeMinutes(m.calls.totalMs))} />
            )}
            {m.calls.longestMs > 0 && (
              <StatTile label="가장 긴 통화" value={formatDuration(wholeMinutes(m.calls.longestMs))} />
            )}
            {m.calls.missed > 0 && <StatTile label="받지 못한 통화" value={times(m.calls.missed)} />}
          </TileRow>
          {group && m.calls.total > 0 && <div className="mt-7">{bars(m.calls.placed, times)}</div>}
        </Figure>
      )}

      <Media report={report} />
    </Section>
  );
}
