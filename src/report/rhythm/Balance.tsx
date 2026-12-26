import { balanceOf, sum, type Report } from "../../analysis";
import { DataRow, DataTable } from "../../charts/DataTable";
import { Figure } from "../../charts/Figure";
import { axisPeriods, monthTicks, type Buckets } from "../../charts/scale";
import { TrendLines } from "../../charts/TrendLines";
import { formatMonth } from "../../format";

/** Whether everyone talks or a few carry the room, month by month. */
export function Balance({ report }: { report: Report }) {
  const { time, overview } = report;
  const S = report.speakers.length;
  const rows = time.months.map((month, m) => {
    const counts = time.monthlyBySpeaker.subarray(m * S, (m + 1) * S);
    const total = sum(counts);
    // The fewest people who together sent half of it.
    const leaders: number[] = [];
    let sent = 0;
    for (const s of [...counts.keys()].sort((a, b) => counts[b] - counts[a])) {
      if (sent * 2 >= total) break;
      leaders.push(s);
      sent += counts[s];
    }
    return { month, leaders, ...balanceOf(counts) };
  });
  // Two people are already told apart by the share chart.
  if (overview.speakers < 3 || rows.filter((r) => Number.isFinite(r.effective)).length < 3) return null;

  const months: Buckets = { unit: "month", keys: time.months };
  const lines = [
    {
      key: "active",
      label: "말한 사람",
      color: "var(--c-mark-strong)",
      values: rows.map((r) => (Number.isFinite(r.effective) ? r.active : Number.NaN)),
    },
    { key: "effective", label: "균등 인원", color: "var(--c-ink)", values: rows.map((r) => r.effective) },
  ];
  return (
    <Figure
      title="참여 균형"
      note="‘균등 인원’은 그 달의 대화가 몇 명이 똑같이 나누어 말한 것과 비슷한지 나타냅니다. 말한 사람 수에 가까우면 모두 고르게 말한 달이고, 훨씬 적으면 몇 명이 이끈 달입니다."
      legend={lines.map(({ label, color }) => ({ label, color }))}
      views={[
        {
          id: "line",
          label: "선",
          render: () => (
            <TrendLines
              periods={axisPeriods(months)}
              ticksFor={(room) => monthTicks(months, room)}
              series={lines}
              format={(v) => `${Number.isInteger(v) ? v : v.toFixed(1)}명`}
              height={240}
            />
          ),
        },
        {
          id: "table",
          label: "표",
          render: () => (
            <DataTable head={["달", "말한 사람", "균등 인원", "메시지의 절반을 보낸 사람"]}>
              {rows
                .filter((r) => Number.isFinite(r.effective))
                .map((r) => (
                  <DataRow
                    key={r.month}
                    cells={[
                      formatMonth(r.month),
                      `${r.active}명`,
                      `${r.effective.toFixed(1)}명`,
                      r.leaders.map((s) => report.speakers[s]).join(", "),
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
