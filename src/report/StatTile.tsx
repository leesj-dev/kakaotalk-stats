import type { ReactNode } from "react";

/** A number that is the answer, not a one-bar bar chart of the answer. */
export function StatTile({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-ink-3">{label}</dt>
      <dd className="display mt-1 truncate text-[1.5rem]">{value}</dd>
      {note !== undefined && <dd className="mt-0.5 text-sm text-ink-3">{note}</dd>}
    </div>
  );
}

export function TileRow({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-2 gap-x-5 gap-y-6 sm:grid-cols-4">{children}</dl>;
}
