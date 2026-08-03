import type { ReactNode } from "react";
import type { TooltipState } from "./useTooltip";

export function Tooltip({ tip, width }: { tip: TooltipState | null; width: number }) {
  if (tip === null) return null;

  // Flip before the panel would run off the right edge of the figure.
  const flip = width > 0 && tip.x > width - 150;

  return (
    <div
      role="tooltip"
      data-export-hide="true"
      className="pointer-events-none absolute z-20 min-w-[7rem] max-w-[15rem] rounded-sm border border-rule-strong bg-paper px-3 py-2 text-[0.75rem] leading-relaxed shadow-lg shadow-black/10"
      style={{
        left: tip.x,
        top: tip.y,
        transform: `translate(${flip ? "calc(-100% - 12px)" : "12px"}, -50%)`,
      }}
    >
      {tip.content}
    </div>
  );
}

/** Consistent tooltip body: a heading line then label/value rows. */
export function TipRows({
  heading,
  rows,
}: {
  heading: ReactNode;
  rows: Array<{ label: string; value: ReactNode; color?: string }>;
}) {
  return (
    <>
      <p className="mb-1.5 font-semibold text-ink">{heading}</p>
      <ul className="space-y-0.5">
        {rows.map((row, i) => (
          <li key={i} className="flex items-center gap-2 whitespace-nowrap">
            {row.color !== undefined && (
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-[1px]"
                style={{ background: row.color }}
              />
            )}
            <span className="flex-1 truncate text-ink-2">{row.label}</span>
            <span className="tabular-nums font-medium text-ink">{row.value}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
