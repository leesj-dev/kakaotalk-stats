interface PairedBarDatum {
  key: string;
  label: string;
  before: number;
  after: number;
  /** Identity colour; the earlier value wears a paler step of it. */
  color?: string;
}

/**
 * Two values of one thing over each other, the earlier one paler and thinner.
 *
 * All bars share one scale, so rows can be compared as well as pairs.
 */
export function PairedBars({
  data,
  names,
  format,
  change,
  split = false,
}: {
  data: PairedBarDatum[];
  /** what the two bars are, for the accessible label */
  names: [string, string];
  format: (value: number) => string;
  /** Printed at the right of the row. */
  change: (before: number, after: number) => string;
  /** Two columns on wide screens, for a long list of short bars. */
  split?: boolean;
}) {
  const ceiling = Math.max(Number.EPSILON, ...data.flatMap((d) => [d.before, d.after]).filter(Number.isFinite));
  const tail = 1 + 0.6 * Math.max(0, ...data.flatMap((d) => [d.before, d.after]).map((v) => format(v).length));

  const bar = (d: PairedBarDatum, late: boolean) => {
    const v = late ? d.after : d.before;
    const color = d.color ?? "var(--c-ink)";
    return (
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="sr-only">{names[late ? 1 : 0]}</span>
        <div
          aria-hidden="true"
          className={[
            "min-w-1 shrink-0",
            late ? "h-5 rounded-[4px_10px_10px_10px]" : "h-2.5 rounded-[3px_5px_5px_5px]",
          ].join(" ")}
          style={{
            width: `calc((100% - ${tail}rem) * ${Number.isFinite(v) ? v / ceiling : 0})`,
            background: late ? color : `color-mix(in oklab, ${color} 38%, var(--c-paper))`,
          }}
        />
        <span className={["tnum shrink-0 whitespace-nowrap text-sm", late ? "font-semibold" : "text-ink-3"].join(" ")}>
          {format(v)}
        </span>
      </div>
    );
  };

  return (
    <ul className={["grid gap-y-4", split ? "lg:grid-cols-2 lg:gap-x-14" : ""].join(" ")}>
      {data.map((d) => (
        <li key={d.key} className="min-w-0">
          <p className="mb-1.5 flex items-baseline justify-between gap-4">
            <span className="min-w-0 truncate text-[0.9375rem] font-semibold">{d.label}</span>
            <span className="tnum shrink-0 text-sm text-ink-2">{change(d.before, d.after)}</span>
          </p>
          <div className="space-y-1">
            {bar(d, false)}
            {bar(d, true)}
          </div>
        </li>
      ))}
    </ul>
  );
}
