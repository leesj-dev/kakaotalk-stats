import type { ReactNode } from "react";
import type { Report, Stretch } from "../analysis";
import { formatDuration } from "../analysis";
import { dayIndex } from "../analysis/dates";
import { DataRow, DataTable, Figure } from "../charts/Figure";
import { RankedBars } from "../charts/RankedBars";
import { Chronicle } from "./Chronicle";
import { Media } from "./Media";
import { clock, formatSpan, hourName, longDay, wholeMinutes } from "./format";
import { Empty, Pair, Section } from "./Section";
import { StatTile, TileRow } from "./StatTile";
import { count, pct, useSpeakers } from "./useSpeakers";

const span = (s: Stretch | null) => (s === null ? "없음" : `${count(s.days)}일`);
const spanDates = (s: Stretch | null) => (s === null ? undefined : formatSpan(s.from, s.to));

export interface RecordItem {
  term: string;
  value: string;
  detail?: string;
  quote?: string;
}

/** The room's extremes, most telling first. Shared with the overview. */
export function recordsOf(report: Report): RecordItem[] {
  const { media, moments: m, time, speakers } = report;
  const when = (ts: number) => `${longDay(dayIndex(ts))} ${clock(ts)}`;
  const out: RecordItem[] = [];

  if (time.peakDay !== null) out.push({ term: "가장 많이 말한 날", value: `${count(time.peakDay.count)}개`, detail: longDay(time.peakDay.day) });
  if (m.busiestHour !== null) {
    const hour = new Date(m.busiestHour.ts).getHours();
    out.push({ term: "가장 바빴던 한 시간", value: `${count(m.busiestHour.count)}개`, detail: `${longDay(dayIndex(m.busiestHour.ts))} ${hourName(hour)}` });
  }
  if (m.longestSession !== null) {
    const s = m.longestSession;
    out.push({
      term: "메시지가 가장 많은 대화",
      value: `${count(s.messages)}개`,
      detail: `${when(s.from)}부터 ${formatDuration(wholeMinutes(s.to - s.from))}, ${s.people}명`,
    });
  }
  if (time.longestStreak !== null) out.push({ term: "연속으로 대화한 날", value: span(time.longestStreak), detail: spanDates(time.longestStreak) });
  if (time.longestSilence !== null) out.push({ term: "가장 긴 침묵", value: span(time.longestSilence), detail: spanDates(time.longestSilence) });
  if (m.monologue !== null && m.monologue.count > 2) {
    out.push({ term: "혼자 이어서 보낸 메시지", value: `${count(m.monologue.count)}개`, detail: `${speakers[m.monologue.speaker]}, ${when(m.monologue.ts)}` });
  }
  if (m.longestMessage !== null) {
    out.push({
      term: "가장 긴 메시지",
      value: `${count(m.longestMessage.length)}자`,
      detail: `${speakers[m.longestMessage.speaker]}, ${longDay(dayIndex(m.longestMessage.ts))}`,
      quote: m.longestMessage.text,
    });
  }
  if (media.photoDay !== null && media.photoDay.count >= 2) {
    out.push({ term: "사진을 가장 많이 보낸 날", value: `${count(media.photoDay.count)}장`, detail: longDay(media.photoDay.day) });
  }
  return out;
}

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
    <RankedBars
      data={speakers.map((s) => ({ key: String(s.index), label: s.name, value: values[s.index], color: s.color, sub: sub?.(values[s.index]) }))}
      format={format}
    />
  );
  const days = (v: number) => `${count(v)}일`;
  const times = (v: number) => `${count(v)}번`;
  const group = speakers.length >= 2;

  return (
    <Section>
      {m.first !== null && (
        <Figure title="첫 메시지" aside={`${longDay(dayIndex(m.first.ts))} ${clock(m.first.ts)}`}>
          <p className="mb-1.5 text-sm text-ink-2">{report.speakers[m.first.speaker]}</p>
          <p className="bubble w-fit max-w-full bg-paper-deep px-5 py-3.5 text-[1.1875rem] font-semibold">{m.first.text}</p>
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
                <p className="display text-xl">{count(x.n)}번째</p>
                <p className="mt-1 truncate text-sm">{report.speakers[x.speaker]}</p>
                <p className="text-sm text-ink-3">{longDay(dayIndex(x.ts))}</p>
              </li>
            ))}
          </ol>
        </Figure>
      )}

      {group && (
        <Pair>
          <Figure
            title="출석"
            note={`대화가 있던 ${count(time.activeDays)}일 가운데 말한 날입니다.`}
            views={[
              { id: "chart", label: "그래프", render: () => bars(m.attendance.map((a) => a.days), days, (v) => pct(v / time.activeDays)) },
              {
                id: "table",
                label: "표",
                render: () => (
                  <DataTable head={["이름", "말한 날", "연속", "가장 오래 비운 기간"]}>
                    {speakers.map((s) => {
                      const a = m.attendance[s.index];
                      return <DataRow key={s.index} cells={[s.name, days(a.days), span(a.streak), a.absence === null ? "없음" : `${span(a.absence)} (${spanDates(a.absence)})`]} />;
                    })}
                  </DataTable>
                ),
              },
            ]}
          />
          <Figure title="하루의 주인공" note="그날 메시지를 가장 많이 보낸 날의 수입니다.">
            {bars(m.dayTops, days)}
          </Figure>
        </Pair>
      )}

      {group && (
        <Pair>
          <Figure title="하루의 첫마디" note="오전 5시부터 다음 날 오전 5시까지를 하루로 봅니다.">
            {bars(m.dayFirsts, days)}
          </Figure>
          <Figure title="하루의 끝마디">
            {bars(m.dayLasts, days)}
          </Figure>
        </Pair>
      )}

      {(m.lateNights.some((v) => v > 0) || m.echoes.chains > 0) && (
        <Pair>
          {m.lateNights.some((v) => v > 0) && (
            <Figure title="깨어 있던 새벽" note="오전 2시부터 5시 사이에 메시지를 보낸 날의 수입니다.">
              {bars(m.lateNights, days)}
            </Figure>
          )}
          {m.echoes.chains > 0 && (
            <Figure title="따라 말하기" note={`다른 사람이 똑같은 말을 바로 이어 보낸 일이 ${count(m.echoes.chains)}번 있었습니다. 웃음은 뺐습니다.`}>
              {bars(m.echoes.joined, times)}
              {m.echoes.longest !== null && (
                <p className="mt-5 text-sm text-ink-2">
                  가장 길게 이어진 말은 {m.echoes.longest.people}명이 보낸 <strong className="font-semibold text-ink">‘{m.echoes.longest.text}’</strong>입니다.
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
            {m.calls.totalMs > 0 && <StatTile label="통화 시간" value={formatDuration(wholeMinutes(m.calls.totalMs))} />}
            {m.calls.longestMs > 0 && <StatTile label="가장 긴 통화" value={formatDuration(wholeMinutes(m.calls.longestMs))} />}
            {m.calls.missed > 0 && <StatTile label="받지 못한 통화" value={times(m.calls.missed)} />}
          </TileRow>
          {group && m.calls.total > 0 && <div className="mt-7">{bars(m.calls.placed, times)}</div>}
        </Figure>
      )}

      <Media report={report} />
    </Section>
  );
}
