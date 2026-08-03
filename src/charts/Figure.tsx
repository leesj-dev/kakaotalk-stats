import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { exportNodeToPng } from "../components/exportPng";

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
  /** One or two sentences saying how to read it. Sits under the title. */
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
  /** Extra controls, right-aligned in the header row. */
  actions?: ReactNode;
  /** Overrides the room name from context; rarely needed. */
  exportName?: string;
  children?: ReactNode;
}

export function Figure({ title, note, legend, legendSelection, views, actions, exportName, children }: FigureProps) {
  const [active, setActive] = useState(0);
  const [saving, setSaving] = useState(false);
  const root = useRef<HTMLElement>(null);
  const contextName = useContext(ExportNameContext);
  const prefix = exportName ?? contextName;

  const save = async () => {
    if (root.current === null) return;
    setSaving(true);
    try {
      await exportNodeToPng(root.current, `${prefix ?? "대화 연감"} · ${title}`);
    } finally {
      setSaving(false);
    }
  };

  const current = views !== undefined && views.length > 0 ? views[Math.min(active, views.length - 1)] : null;

  return (
    <figure
      ref={root}
      className="border-t border-rule pt-5"
    >
      <figcaption className="mb-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-[1.05rem] font-bold tracking-[-0.01em] sm:text-[1.15rem]">{title}</h3>
          {(current?.note ?? note) !== undefined && (
            <p className="mt-2 max-w-[62ch] text-[0.8rem] leading-[1.75] text-ink-2">{current?.note ?? note}</p>
          )}
        </div>

        <div
          data-export-hide="true"
          className="flex shrink-0 items-center gap-2"
        >
          {actions}
          {views !== undefined && views.length > 1 && (
            <Segmented
              options={views.map((v) => v.label)}
              active={Math.min(active, views.length - 1)}
              onChange={setActive}
            />
          )}
          {prefix !== null && (
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              aria-label="이 카드를 이미지로 저장"
              title="이미지로 저장"
              className="grid size-[26px] place-items-center rounded-sm border border-rule text-ink-2 transition-colors hover:border-ink hover:text-ink disabled:opacity-50"
            >
              <svg
                viewBox="0 0 16 16"
                className="size-3.5"
                aria-hidden="true"
              >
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
          )}
        </div>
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

/** One control for two or three renderings of the same figure. */
export function Segmented({ options, active, onChange }: { options: string[]; active: number; onChange: (index: number) => void }) {
  return (
    <div
      role="tablist"
      className="flex items-center gap-px overflow-hidden rounded-sm border border-rule"
    >
      {options.map((label, i) => (
        <button
          key={label}
          role="tab"
          type="button"
          aria-selected={i === active}
          onClick={() => onChange(i)}
          className={[
            "px-2.5 py-1 text-[0.7rem] font-medium transition-colors",
            i === active ? "bg-ink text-paper" : "text-ink-2 hover:bg-paper-deep hover:text-ink",
          ].join(" ")}
        >
          {label}
        </button>
      ))}
    </div>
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
            className="flex items-center gap-1.5 text-[0.75rem] text-ink-2"
          >
            <span
              aria-hidden="true"
              className="size-2.5 shrink-0 rounded-[1px]"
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
    <div
      data-export-hide="true"
      className="mb-4 flex flex-wrap items-center gap-1.5"
    >
      <button
        type="button"
        onClick={() => onSelect(null)}
        aria-pressed={selected === null}
        className={[
          "rounded-full border px-2.5 py-1 text-[0.72rem] transition-colors",
          selected === null ? "border-ink bg-ink text-paper" : "border-rule text-ink-2 hover:border-ink hover:text-ink",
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
              "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.72rem] transition-colors",
              on ? "border-ink text-ink" : "border-rule text-ink-2 hover:border-ink hover:text-ink",
            ].join(" ")}
          >
            <span
              aria-hidden="true"
              className="size-2.5 shrink-0 rounded-[1px]"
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
    <div className="overflow-x-auto">
      <table className="w-full min-w-[22rem] border-collapse text-[0.78rem]">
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
    </div>
  );
}

export function DataRow({ cells }: { cells: ReactNode[] }) {
  return (
    <tr className="border-b border-rule">
      {cells.map((cell, i) => (
        <td
          key={i}
          className={["py-1.5 pr-4", i === 0 ? "text-ink" : "text-right tabular-nums text-ink-2"].join(" ")}
        >
          {cell}
        </td>
      ))}
    </tr>
  );
}
