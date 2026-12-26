import type { ReactNode } from "react";
import { toneOf, type Tone } from "./layout";

export function Heading({ children }: { children: ReactNode }) {
  return <p className="text-[34px] font-extrabold leading-tight tracking-[-0.03em]">{children}</p>;
}

/** A person's initial in their colour. */
export function Portrait({ name, color, size = 52 }: { name: string; color: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="grid shrink-0 place-items-center font-bold text-white"
      style={{ width: size, height: size, borderRadius: size * 0.38, fontSize: size * 0.42, background: color }}
    >
      {[...name.trim()][0] ?? ""}
    </span>
  );
}

const COLUMNS = { 2: "grid-cols-2 gap-x-6", 3: "grid-cols-3 gap-x-4", 4: "grid-cols-4 gap-x-4" } as const;

/** Labels over figures, a few to a row. */
export function Facts({
  items,
  tone,
  columns = 2,
}: {
  items: Array<[string, string]>;
  tone: Tone;
  columns?: 2 | 3 | 4;
}) {
  return (
    <dl className={`grid shrink-0 gap-y-4 ${COLUMNS[columns]}`}>
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className={`text-[19px] ${toneOf(tone).soft}`}>{label}</dt>
          <dd
            className={`mt-0.5 truncate font-extrabold tracking-[-0.035em] ${columns === 2 ? "text-[31px]" : "text-[28px]"}`}
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** 24 columns with the busiest one picked out. */
export function HourColumns({
  hours,
  peak,
  color,
  rest,
  height,
}: {
  hours: ArrayLike<number>;
  peak: number;
  color: string;
  rest: string;
  height: number;
}) {
  const max = Math.max(1, ...Array.from(hours));
  return (
    <div className="flex items-end gap-1" style={{ height }}>
      {Array.from(hours, (v, h) => (
        <span
          key={h}
          className="flex-1 rounded-[2px_5px_0_0]"
          style={{ height: `${Math.max(3, (v / max) * 100)}%`, background: h === peak ? color : rest }}
        />
      ))}
    </div>
  );
}
