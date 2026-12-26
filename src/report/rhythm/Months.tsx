import { dayIndexToParts, sum, type Report } from "../../analysis";
import { DataRow, DataTable } from "../../charts/DataTable";
import { Figure } from "../../charts/Figure";
import { formatCount, formatPercent, formatPeriod } from "../../format";

/** Each month in one line: how much, who most, which day, and what about. */
export function Months({ report }: { report: Report }) {
  const { time, words } = report;
  const S = report.speakers.length;
  if (time.months.length < 2) return null;

  const rows = time.months.map((month, m) => {
    const bySpeaker = time.monthlyBySpeaker.subarray(m * S, (m + 1) * S);
    const total = sum(bySpeaker);
    let peak = -1;
    time.days.forEach((day, d) => {
      const at = dayIndexToParts(day);
      if (at.year * 12 + at.month - 1 === month && (peak < 0 || time.dailyTotal[d] > time.dailyTotal[peak])) peak = d;
    });
    return {
      month,
      total,
      top: bySpeaker.indexOf(Math.max(...bySpeaker)),
      peak,
      words: words?.monthly.find((w) => w.month === month)?.words ?? [],
    };
  });
  const most = Math.max(...rows.map((r) => r.total));

  return (
    <Figure title="달별 요약">
      <DataTable head={["달", "메시지", "가장 많이 말한 사람", "가장 많이 말한 날", "그 달의 단어"]}>
        {rows
          .filter((r) => r.total > 0)
          .map((r) => (
            <DataRow
              key={r.month}
              cells={[
                <span key="month" className="whitespace-nowrap font-semibold">
                  {formatPeriod("month", r.month)}
                </span>,
                <span key="total" className="flex items-center justify-end gap-2.5 whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="hidden h-2.5 rounded-[2px_5px_5px_5px] bg-mark-strong sm:block"
                    style={{ width: `${(r.total / most) * 5}rem` }}
                  />
                  {formatCount(r.total)}개
                </span>,
                `${report.speakers[r.top]} ${formatPercent(time.monthlyBySpeaker[time.months.indexOf(r.month) * S + r.top] / r.total)}`,
                `${dayIndexToParts(time.days[r.peak]).date}일 ${formatCount(time.dailyTotal[r.peak])}개`,
                r.words.length === 0 ? "" : r.words.map((w) => w.word).join(", "),
              ]}
            />
          ))}
      </DataTable>
    </Figure>
  );
}
