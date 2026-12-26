import type { Report } from "../../analysis";
import { DataRow, DataTable } from "../../charts/DataTable";
import { Figure } from "../../charts/Figure";
import { seriesColor } from "../../charts/palette";
import { Swatch } from "../../charts/Swatch";

/** Titles that changed hands first, then the ones that were kept. */
export function TitleHolders({ before, after, names }: { before: Report; after: Report; names: [string, string] }) {
  const ids = new Map([...before.titles, ...after.titles].map((t) => [t.id, t.label]));
  const rows = [...ids]
    .map(([id, label]) => {
      const [a, b] = [before, after].map((r) => r.titles.find((t) => t.id === id)?.speaker);
      return { id, label, a, b };
    })
    .sort((x, y) => Number(x.a === x.b) - Number(y.a === y.b));
  if (rows.length === 0) return null;
  const who = (s: number | undefined) =>
    s === undefined ? (
      "없음"
    ) : (
      <span className="inline-flex max-w-[9rem] items-center gap-1.5">
        <Swatch color={seriesColor(after.slot[s])} />
        <span className="truncate">{after.speakers[s]}</span>
      </span>
    );
  return (
    <Figure title="칭호의 주인">
      <DataTable head={["칭호", ...names]}>
        {rows.map((r) => (
          <DataRow
            key={r.id}
            cells={[
              <span key="label" className={r.a === r.b ? "" : "font-bold"}>
                {r.label}
              </span>,
              who(r.a),
              who(r.b),
            ]}
          />
        ))}
      </DataTable>
    </Figure>
  );
}
