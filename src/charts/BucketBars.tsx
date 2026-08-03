import { sequentialColor } from "./palette";
import { useMeasure } from "./useMeasure";
import { TipRows, Tooltip } from "./Tooltip";
import { useTooltip } from "./useTooltip";

export interface BucketDatum {
  key: string;
  label: string;
  /** shares summing to 1, aligned with `buckets` */
  values: Float64Array;
  count: number;
}

/**
 * How each person's replies split across fixed time buckets.
 *
 * This is the reading that survives a txt export. There, both timestamps are
 * truncated to the minute, so most gaps are recorded as exactly zero and every
 * quartile collapses onto the same value — the median stops distinguishing
 * anyone. The share of replies landing in each bucket still does.
 *
 * The ramp is ordinal (fast → slow), not categorical: these buckets have a
 * natural order, so one hue light-to-dark is the correct encoding.
 */
export function BucketBars({
  data,
  buckets,
}: {
  data: BucketDatum[];
  buckets: readonly string[];
}) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const { tip, show, hide } = useTooltip();

  // Start above the palest step so the first bucket still reads against paper.
  const colorOf = (i: number) =>
    sequentialColor(0.28 + (i / Math.max(1, buckets.length - 1)) * 0.62);

  return (
    <div ref={ref} className="relative">
      <ul className="space-y-3">
        {data.map((d) => (
          <li key={d.key} className="grid items-center gap-3" style={{ gridTemplateColumns: "minmax(4rem,6rem) 1fr auto" }}>
            <span className="truncate text-[0.82rem] font-medium">{d.label}</span>

            <span className="flex h-4 gap-px overflow-hidden rounded-[3px]">
              {[...d.values].map((share, i) =>
                share <= 0 ? null : (
                  <span
                    key={i}
                    className="block"
                    style={{ width: `${share * 100}%`, background: colorOf(i) }}
                    onMouseEnter={(e) => {
                      const box = ref.current?.getBoundingClientRect();
                      if (box === undefined) return;
                      show(
                        e.clientX - box.left,
                        e.clientY - box.top,
                        <TipRows
                          heading={d.label}
                          rows={[...d.values].map((v, j) => ({
                            label: buckets[j],
                            value: `${(v * 100).toFixed(1)}%`,
                            color: colorOf(j),
                          }))}
                        />,
                      );
                    }}
                    onMouseLeave={hide}
                  />
                ),
              )}
            </span>

            <span className="tabular-nums text-[0.78rem] text-ink-2">
              {(d.values[0] * 100).toFixed(0)}%
            </span>
          </li>
        ))}
      </ul>

      <ul className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {buckets.map((label, i) => (
          <li key={label} className="flex items-center gap-1.5 text-[0.72rem] text-ink-2">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-[1px]"
              style={{ background: colorOf(i) }}
            />
            {label}
          </li>
        ))}
        <li className="text-[0.7rem] text-ink-3">· 오른쪽 숫자는 1분 미만 비율</li>
      </ul>

      <Tooltip tip={tip} width={width} />
    </div>
  );
}
