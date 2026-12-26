import type { ReactNode } from "react";
import { ScrollArea } from "../components/ScrollArea";

/** The shared table shell, so every twin looks like the same table. */
export function DataTable({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return (
    <ScrollArea>
      <table className="w-full min-w-[22rem] border-collapse text-sm">
        <thead>
          <tr className="border-b border-rule-strong text-left">
            {head.map((cell, i) => (
              <th
                key={i}
                scope="col"
                className={["py-2 pr-4 font-semibold text-ink-2", i === 0 ? "" : "text-right tabular-nums"].join(" ")}
              >
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </ScrollArea>
  );
}

export function DataRow({ cells }: { cells: ReactNode[] }) {
  return (
    <tr className="border-b border-rule">
      {cells.map((cell, i) => (
        <td
          key={i}
          className={["py-2 pr-4", i === 0 ? "text-ink" : "text-right tabular-nums text-ink-2"].join(" ")}
        >
          {cell}
        </td>
      ))}
    </tr>
  );
}
