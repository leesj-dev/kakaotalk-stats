import { dayIndex, hourOf, type Report, type Stretch } from "../analysis";
import {
  formatClock,
  formatCount,
  formatDuration,
  formatHour,
  formatLongDay,
  formatSpan,
  wholeMinutes,
} from "../format";

/** How many days a run or a silence lasted, and which. */
export const stretchDays = (s: Stretch | null) => (s === null ? "없음" : `${formatCount(s.days)}일`);
export const stretchDates = (s: Stretch | null) => (s === null ? undefined : formatSpan(s.from, s.to));

export interface RecordItem {
  term: string;
  value: string;
  detail?: string;
  quote?: string;
}

/** The room's extremes, most telling first. Shared with the overview. */
export function recordsOf(report: Report): RecordItem[] {
  const { media, moments: m, time, speakers } = report;
  const when = (ts: number) => `${formatLongDay(dayIndex(ts))} ${formatClock(ts)}`;
  const out: RecordItem[] = [];

  if (time.peakDay !== null)
    out.push({
      term: "가장 많이 말한 날",
      value: `${formatCount(time.peakDay.count)}개`,
      detail: formatLongDay(time.peakDay.day),
    });
  if (m.busiestHour !== null) {
    const hour = hourOf(m.busiestHour.ts);
    out.push({
      term: "가장 바빴던 한 시간",
      value: `${formatCount(m.busiestHour.count)}개`,
      detail: `${formatLongDay(dayIndex(m.busiestHour.ts))} ${formatHour(hour)}`,
    });
  }
  if (m.longestSession !== null) {
    const s = m.longestSession;
    out.push({
      term: "메시지가 가장 많은 대화",
      value: `${formatCount(s.messages)}개`,
      detail: `${when(s.from)}부터 ${formatDuration(wholeMinutes(s.to - s.from))}, ${s.people}명`,
    });
  }
  if (time.longestStreak !== null)
    out.push({
      term: "연속으로 대화한 날",
      value: stretchDays(time.longestStreak),
      detail: stretchDates(time.longestStreak),
    });
  if (time.longestSilence !== null)
    out.push({
      term: "가장 긴 침묵",
      value: stretchDays(time.longestSilence),
      detail: stretchDates(time.longestSilence),
    });
  if (m.monologue !== null && m.monologue.count > 2) {
    out.push({
      term: "혼자 이어서 보낸 메시지",
      value: `${formatCount(m.monologue.count)}개`,
      detail: `${speakers[m.monologue.speaker]}, ${when(m.monologue.ts)}`,
    });
  }
  if (m.longestMessage !== null) {
    out.push({
      term: "가장 긴 메시지",
      value: `${formatCount(m.longestMessage.length)}자`,
      detail: `${speakers[m.longestMessage.speaker]}, ${formatLongDay(dayIndex(m.longestMessage.ts))}`,
      quote: m.longestMessage.text,
    });
  }
  if (media.photoDay !== null && media.photoDay.count >= 2) {
    out.push({
      term: "사진을 가장 많이 보낸 날",
      value: `${formatCount(media.photoDay.count)}장`,
      detail: formatLongDay(media.photoDay.day),
    });
  }
  return out;
}
