import { dayIndex, dayIndexToParts, hourOf } from "../../analysis";
import { formatCount, formatDuration, formatHour, formatMonthDay, wholeMinutes } from "../../format";
import { fit, toneOf, type FaceProps } from "./layout";
import { Heading } from "./parts";

const dateOf = (day: number, withYear: boolean) => {
  if (!withYear) return formatMonthDay(day);
  const { year, month, date } = dayIndexToParts(day);
  return `${year}. ${month}. ${date}.`;
};

/** The room's extremes, set as large as they are. */
export function RecordsFace({ report, tone }: FaceProps) {
  const { time, moments: m, overview } = report;
  const year = dayIndexToParts(dayIndex(overview.firstTs)).year !== dayIndexToParts(dayIndex(overview.lastTs)).year;
  const rows: Array<[string, string, string]> = [];
  if (time.peakDay !== null)
    rows.push([`${formatCount(time.peakDay.count)}개`, "하루 최다 메시지", dateOf(time.peakDay.day, year)]);
  if (m.busiestHour !== null) {
    rows.push([
      `${formatCount(m.busiestHour.count)}개`,
      "한 시간 최다 메시지",
      `${dateOf(dayIndex(m.busiestHour.ts), year)} ${formatHour(hourOf(m.busiestHour.ts))}`,
    ]);
  }
  if (m.longestSession !== null) {
    const length = m.longestSession.to - m.longestSession.from;
    rows.push([
      `${formatCount(m.longestSession.messages)}개`,
      "메시지가 가장 많은 대화",
      `${dateOf(dayIndex(m.longestSession.from), year)}, ${formatDuration(wholeMinutes(length))}`,
    ]);
  }
  if (time.longestStreak !== null) {
    rows.push([
      `${formatCount(time.longestStreak.days)}일`,
      "연속으로 대화",
      `${dateOf(time.longestStreak.from, year)}부터`,
    ]);
  }
  if (m.monologue !== null && m.monologue.count > 2)
    rows.push([`${formatCount(m.monologue.count)}개`, "혼자 이어 보낸 메시지", report.speakers[m.monologue.speaker]]);
  if (time.longestSilence !== null)
    rows.push([
      `${formatCount(time.longestSilence.days)}일`,
      "가장 긴 침묵",
      `${dateOf(time.longestSilence.from, year)}부터`,
    ]);
  if (rows.length < 6 && m.longestMessage !== null)
    rows.push([
      `${formatCount(m.longestMessage.length)}자`,
      "가장 긴 메시지",
      report.speakers[m.longestMessage.speaker],
    ]);

  return (
    <>
      <Heading>최고 기록</Heading>
      <ul className="mt-7 flex flex-1 flex-col justify-between">
        {rows.slice(0, 6).map(([value, label, detail]) => (
          <li key={label} className="border-t-2 border-[#e2e5e9] pt-2.5">
            <div className="flex items-baseline justify-between gap-5">
              <span className="text-[23px] font-semibold">{label}</span>
              <span className={`truncate text-[19px] ${toneOf(tone).soft}`}>{detail}</span>
            </div>
            <p className="font-extrabold leading-[1.1] tracking-[-0.05em]" style={{ fontSize: fit(value, 55) }}>
              {value}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
