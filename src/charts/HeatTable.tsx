import type { ReactNode } from "react";
import { ScrollArea } from "../components/ScrollArea";
import { sequentialColor } from "./palette";

interface HeatRow {
  key: string;
  label: string;
  /** What the row counts, when its name does not say. */
  hint?: string;
  values: number[];
  format: (value: number) => string;
}

/** Past this the ramp is too dark for ink to be read on. */
const DARKEST = 3 / 7;

/**
 * People across, measures down, shaded within each row.
 *
 * Rows have different units, so shade only ever compares people on one measure.
 * Every cell prints its value: the shade finds the maximum, the figure says it.
 */
export function HeatTable({ columns, rows }: { columns: Array<{ key: string; label: ReactNode }>; rows: HeatRow[] }) {
  return (
    <ScrollArea>
      <table className="w-full border-separate border-spacing-0.5 text-sm">
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 z-10 bg-paper py-2 pr-4" />
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className="min-w-[5.25rem] max-w-[8rem] truncate px-2 py-2 text-center font-semibold"
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const known = row.values.filter(Number.isFinite);
            const max = Math.max(...known, Number.EPSILON);
            return (
              <tr key={row.key}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 whitespace-nowrap bg-paper py-1.5 pr-4 text-left font-medium"
                >
                  {row.label}
                  {row.hint !== undefined && (
                    <span className="ml-2 hidden font-normal text-ink-3 md:inline">{row.hint}</span>
                  )}
                </th>
                {row.values.map((v, i) => (
                  <td
                    key={columns[i].key}
                    className={[
                      "rounded-lg px-2 py-2 text-center",
                      v === max && known.length > 1 ? "font-bold" : "",
                    ].join(" ")}
                    style={{ background: sequentialColor(Number.isFinite(v) ? (v / max) * DARKEST : 0) }}
                  >
                    {Number.isFinite(v) ? row.format(v) : "—"}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </ScrollArea>
  );
}
