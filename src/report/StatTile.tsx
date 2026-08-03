import type { ReactNode } from "react";

/**
 * A number that is the answer, not a one-bar bar chart of the answer.
 *
 * Proportional figures, not `tabular-nums` — equal-width digits make "121" look
 * loose at display sizes. Tabular is for columns that must align.
 */
export function StatTile({
  label,
  value,
  unit,
  note,
  size = "md",
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  note?: string;
  size?: "md" | "lg";
}) {
  return (
    <div className="border-t border-rule pt-3">
      <p className="text-md font-semibold tracking-[0.1em] text-ink-3">{label}</p>
      {/* Capped well below the old 3.4rem: a six-digit character count at that
          size overflows its track and collides with the tile beside it. */}
      <p className={["display mt-2", size === "lg" ? "text-[clamp(1.6rem,3vw,2.6rem)]" : "text-[clamp(1.35rem,2.4vw,2rem)]"].join(" ")}>
        {value}
        {unit !== undefined && <span className="ml-1 align-baseline text-[0.42em] font-semibold tracking-normal text-ink-3">{unit}</span>}
      </p>
      {note !== undefined && <p className="mt-1.5 text-[0.72rem] text-ink-3">{note}</p>}
    </div>
  );
}

/**
 * Three across, wrapping to a second row.
 *
 * Six of these numbers will not fit one 968 px column at a headline size — the
 * only way to squeeze them in is to shrink the type until it stops being a
 * headline. Three per row keeps the scale and divides evenly.
 */
export function TileRow({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-3">{children}</div>;
}
