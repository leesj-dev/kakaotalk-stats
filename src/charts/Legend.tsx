import { Swatch } from "./Swatch";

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

/** Always present for two or more series, so identity is never colour alone. */
export function Legend({ items, selection }: { items: LegendItem[]; selection?: LegendSelection }) {
  if (selection === undefined) {
    return (
      <ul className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {items.map((item) => (
          <li key={item.label} className="flex items-center gap-1.5 text-sm text-ink-2">
            <Swatch color={item.color} />
            <span className="truncate">{item.label}</span>
          </li>
        ))}
      </ul>
    );
  }

  const { selected, onSelect } = selection;
  const chip = (on: boolean) =>
    [
      "flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors",
      on ? "bg-ink text-paper" : "bg-paper-deep text-ink-2 hover:bg-paper-inset hover:text-ink",
    ].join(" ");
  return (
    <div className="mb-4 flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        data-export-hide="true"
        onClick={() => onSelect(null)}
        aria-pressed={selected === null}
        className={chip(selected === null)}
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
            className={chip(on)}
          >
            <Swatch color={item.color} />
            <span className="max-w-[9rem] truncate">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}
