import { createContext, useContext, useRef, useState, type ReactNode, type RefObject } from "react";
import { exportNodeToPng } from "../components/exportPng";
import { ScrollArea } from "../components/ScrollArea";
import { Segmented } from "../components/Segmented";

/**
 * The room name every figure prefixes its exported filename with. Supplied once
 * by the report shell rather than threaded through forty call sites.
 */
const ExportNameContext = createContext<string | null>(null);

export function ExportNameProvider({ name, children }: { name: string; children: ReactNode }) {
  return <ExportNameContext.Provider value={name}>{children}</ExportNameContext.Provider>;
}

export interface LegendItem {
  key?: string;
  label: string;
  color: string;
}

export interface LegendSelection {
  /** Currently isolated series key, or null for "all". */
  selected: string | null;
  onSelect: (key: string | null) => void;
}

export interface FigureView {
  id: string;
  label: string;
  /** Overrides the figure note while this view is showing. */
  note?: ReactNode;
  render: () => ReactNode;
}

export interface FigureProps {
  title: string;
  /** Only what the chart cannot be read without. */
  note?: ReactNode;
  legend?: LegendItem[];
  /** Makes the legend a picker that isolates one series. */
  legendSelection?: LegendSelection;
  /**
   * Alternate renderings of the same figure — chart, bars, table. The last one
   * is conventionally the WCAG-clean table twin, because a tooltip may enhance
   * a value but never be the only way to reach it.
   */
  views?: FigureView[];
  /** A figure worth stating next to the title, or a key to the marks. */
  aside?: ReactNode;
  children?: ReactNode;
}

export function Figure({ title, note, legend, legendSelection, views, aside, children }: FigureProps) {
  const [active, setActive] = useState(0);
  const root = useRef<HTMLElement>(null);

  const current = views !== undefined && views.length > 0 ? views[Math.min(active, views.length - 1)] : null;

  return (
    <figure ref={root} className="min-w-0">
      <figcaption className="mb-5">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <h3 className="display text-[1.375rem]">{title}</h3>
          <div className="flex shrink-0 items-center gap-2">
            {aside !== undefined && <div className="text-sm text-ink-3">{aside}</div>}
          {views !== undefined && views.length > 1 && (
            <div data-export-hide="true"><Segmented
              small
              label={`${title} 보기`}
              options={views.map((v) => v.label)}
              active={Math.min(active, views.length - 1)}
              onChange={setActive}
            /></div>
          )}
          <SaveImage target={root} title={title} className="text-ink-3 hover:bg-paper-deep hover:text-ink" />
          </div>
        </div>
        {(current?.note ?? note) !== undefined && <p className="mt-1.5 text-sm leading-relaxed text-ink-3">{current?.note ?? note}</p>}
      </figcaption>

      {legend !== undefined && legend.length >= 2 && (
        <Legend
          items={legend}
          selection={legendSelection}
        />
      )}

      <div>{current !== null ? current.render() : children}</div>
    </figure>
  );
}

/** Saves one element as a picture. Absent where there is no room to name it after. */
export function SaveImage({
  target,
  title,
  className,
}: {
  target: RefObject<HTMLElement | null>;
  title: string;
  className: string;
}) {
  const prefix = useContext(ExportNameContext);
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");
  if (prefix === null) return null;

  const save = async () => {
    if (target.current === null) return;
    setState("saving");
    try {
      await exportNodeToPng(target.current, `${prefix} ${title}`);
      setState("idle");
    } catch {
      setState("failed");
    }
  };

  return (
    <span data-export-hide="true" className="flex items-center gap-2">
      {state === "failed" && <span role="alert" className="text-sm">저장하지 못했습니다.</span>}
      <button
        type="button"
        onClick={() => void save()}
        disabled={state === "saving"}
        aria-label={`${title} 이미지로 저장`}
        title="이미지로 저장"
        className={`grid size-9 place-items-center rounded-[0.9rem] transition-colors disabled:opacity-50 ${className}`}
      >
        <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
          <path
            fill="none"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M8 2v7m0 0L5.4 6.4M8 9l2.6-2.6M2.5 10v2.5a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1V10"
          />
        </svg>
      </button>
    </span>
  );
}

/** Always present for two or more series, so identity is never colour alone. */
export function Legend({ items, selection }: { items: LegendItem[]; selection?: LegendSelection }) {
  if (selection === undefined) {
    return (
      <ul className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {items.map((item) => (
          <li
            key={item.label}
            className="flex items-center gap-1.5 text-sm text-ink-2"
          >
            <span
              aria-hidden="true"
              className="size-2.5 shrink-0 rounded-[3px]"
              style={{ background: item.color }}
            />
            <span className="truncate">{item.label}</span>
          </li>
        ))}
      </ul>
    );
  }

  const { selected, onSelect } = selection;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        data-export-hide="true"
        onClick={() => onSelect(null)}
        aria-pressed={selected === null}
        className={[
          "min-h-9 rounded-full px-3.5 text-sm font-medium transition-colors",
          selected === null ? "bg-ink text-paper" : "bg-paper-deep text-ink-2 hover:bg-paper-inset hover:text-ink",
        ].join(" ")}
      >
        전체
      </button>
      {items.map((item) => {
        const key = item.key ?? item.label;
        const on = selected === key;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onSelect(on ? null : key)}
            aria-pressed={on}
            className={[
              "flex items-center gap-1.5 min-h-9 rounded-full px-3.5 text-sm font-medium transition-colors",
              on ? "bg-ink text-paper" : "bg-paper-deep text-ink-2 hover:bg-paper-inset hover:text-ink",
            ].join(" ")}
          >
            <span
              aria-hidden="true"
              className="size-2.5 shrink-0 rounded-[3px]"
              style={{ background: item.color }}
            />
            <span className="max-w-[9rem] truncate">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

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
