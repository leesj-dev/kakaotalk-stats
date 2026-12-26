import { sum, WEEKDAY_LABELS, type TimeReport } from "../../analysis";
import { DataRow, DataTable } from "../../charts/DataTable";
import { Figure } from "../../charts/Figure";
import { HOUR_PERIODS } from "../../charts/scale";
import { TrendLines } from "../../charts/TrendLines";
import { formatCount, formatPercent } from "../../format";

/** Fewer messages than this on either side draw a jagged line that means nothing. */
const ENOUGH_FOR_HOURS = 50;

/** How a working day and a day off run, as shares so five days compare with two. */
export function WeekendHours({ time }: { time: TimeReport }) {
  const kinds = [
    {
      key: "weekday",
      label: "평일",
      color: "var(--c-mark-strong)",
      days: WEEKDAY_LABELS.flatMap((l, w) => ("토일".includes(l) ? [] : [w])),
    },
    {
      key: "weekend",
      label: "주말",
      color: "var(--c-ink)",
      days: WEEKDAY_LABELS.flatMap((l, w) => ("토일".includes(l) ? [w] : [])),
    },
  ].map((k) => {
    const hours = HOUR_PERIODS.map((_, h) => k.days.reduce((n, w) => n + time.weekdayHour[w * 24 + h], 0));
    const total = sum(hours);
    const dates = k.days.reduce((n, w) => n + time.weekdayOccurrences[w], 0);
    return { ...k, hours, total, perDay: total / dates, values: hours.map((n) => n / total) };
  });
  if (kinds.some((k) => k.total < ENOUGH_FOR_HOURS)) return null;

  return (
    <Figure
      title="평일과 주말"
      note={`하루 평균은 평일 ${formatCount(Math.round(kinds[0].perDay))}개, 주말 ${formatCount(Math.round(kinds[1].perDay))}개입니다.`}
      legend={kinds.map(({ label, color }) => ({ label, color }))}
      views={[
        {
          id: "line",
          label: "선",
          render: () => (
            <TrendLines
              periods={HOUR_PERIODS}
              ticksFor={(room) =>
                HOUR_PERIODS.filter((h) => h.key % (room < 480 ? 6 : 3) === 0).map((h) => ({
                  at: h.key / 24,
                  label: `${h.key}시`,
                }))
              }
              series={kinds}
              format={(v) => formatPercent(v, 1)}
              formatTick={(v) => formatPercent(v)}
              height={240}
            />
          ),
        },
        {
          id: "table",
          label: "표",
          render: () => (
            <DataTable head={["시간", "평일", "주말"]}>
              {HOUR_PERIODS.map((h) => (
                <DataRow
                  key={h.key}
                  cells={[
                    h.label,
                    ...kinds.map((k) => `${formatPercent(k.values[h.key], 1)} (${formatCount(k.hours[h.key])}개)`),
                  ]}
                />
              ))}
            </DataTable>
          ),
        },
      ]}
    />
  );
}
