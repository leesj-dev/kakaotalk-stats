import { useMemo, useState } from "react";
import { EXPRESSIONS, type Report } from "../analysis";
import { DataRow, DataTable } from "../charts/DataTable";
import { Figure, type FigureView } from "../charts/Figure";
import { HeatTable } from "../charts/HeatTable";
import { RankedBars } from "../charts/RankedBars";
import { axisPeriods, monthTicks } from "../charts/scale";
import { TrendLines } from "../charts/TrendLines";
import { Segmented } from "../components/Segmented";
import { formatCount, formatPercent } from "../format";
import { useSpeakers } from "./useSpeakers";

/** How the room laughs, thanks, apologises and complains. */
export function Expressions({ report }: { report: Report }) {
  const speakers = useSpeakers(report);
  const { expressions: x } = report;
  const S = report.speakers.length;
  const E = EXPRESSIONS.length;
  const used = EXPRESSIONS.map((e, i) => ({ ...e, i, total: x.totals[i] })).filter((e) => e.total > 0);
  const [active, setActive] = useState(0);
  const periods = useMemo(() => axisPeriods({ unit: "month", keys: x.months }), [x.months]);
  if (used.length === 0) return null;

  const chosen = used[Math.min(active, used.length - 1)];
  const share = (m: number, i: number) => (x.monthTexts[m] < 20 ? Number.NaN : x.byMonth[m * E + i] / x.monthTexts[m]);

  const views: FigureView[] = [
    {
      id: "people",
      label: "사람별",
      render: () => (
        <HeatTable
          columns={speakers.map((s) => ({ key: String(s.index), label: s.name }))}
          rows={used.map((e) => ({
            key: e.id,
            label: e.label,
            hint: e.example,
            values: speakers.map((s) =>
              x.texts[s.index] === 0 ? Number.NaN : x.counts[e.i * S + s.index] / x.texts[s.index],
            ),
            format: (v) => formatPercent(v, 1),
          }))}
        />
      ),
    },
    {
      id: "total",
      label: "전체",
      render: () => (
        <RankedBars
          data={[...used].sort((a, b) => b.total - a.total).map((e) => ({ key: e.id, label: e.label, value: e.total }))}
          format={(v) => `${formatCount(v)}개`}
        />
      ),
    },
  ];
  if (x.months.length >= 3) {
    views.push({
      id: "months",
      label: "월별",
      render: () => (
        <>
          <div className="scroll-x -mx-1 -mt-1 mb-4 p-1">
            <div className="w-max">
              <Segmented
                small
                label="표현"
                options={used.map((e) => e.label)}
                active={used.indexOf(chosen)}
                onChange={setActive}
              />
            </div>
          </div>
          <TrendLines
            periods={periods}
            ticksFor={(room) => monthTicks({ unit: "month", keys: x.months }, room)}
            series={[
              {
                key: chosen.id,
                label: chosen.label,
                color: "var(--c-ink)",
                values: x.months.map((_, m) => share(m, chosen.i)),
              },
            ]}
            format={(v) => formatPercent(v, 1)}
          />
        </>
      ),
    });
  }
  views.push({
    id: "table",
    label: "표",
    render: () => (
      <DataTable head={["표현", "예", "전체", ...speakers.map((s) => s.name)]}>
        {used.map((e) => (
          <DataRow
            key={e.id}
            cells={[
              e.label,
              e.example,
              formatCount(e.total),
              ...speakers.map((s) => formatCount(x.counts[e.i * S + s.index])),
            ]}
          />
        ))}
      </DataTable>
    ),
  });

  return <Figure title="감정 표현" note="메시지 가운데 해당 표현이 들어간 비율입니다." views={views} />;
}
