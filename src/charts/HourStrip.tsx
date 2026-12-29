import { useRef } from "react";
import { formatCount } from "../format";
import { Tooltip } from "./Tooltip";
import { useMeasure } from "./useMeasure";
import { useTooltip } from "./useTooltip";

/** One person's day in 24 columns, small enough to sit inside a card. */
export function HourStrip({ hours, color }: { hours: ArrayLike<number>; color: string }) {
  const max = Math.max(1, ...Array.from(hours));
  const [measure, width] = useMeasure<HTMLDivElement>();
  const frame = useRef<HTMLDivElement>(null);
  const { tip, show, hide } = useTooltip(frame);
  return (
    <div ref={measure}>
      <div ref={frame} className="relative" onMouseLeave={hide}>
        <div className="flex items-end gap-0.5" style={{ height: 44 }} role="img" aria-label="시간대별 메시지">
          {Array.from(hours, (v, h) => (
            <div
              key={h}
              onMouseMove={(e) => show(e, `${h}시 ${formatCount(v)}개`)}
              className="flex h-full flex-1 items-end"
            >
              <div
                className="w-full rounded-t-[3px]"
                style={{
                  height: `${Math.max(v > 0 ? 5 : 2, (v / max) * 100)}%`,
                  background: v > 0 ? color : "var(--c-axis)",
                }}
              />
            </div>
          ))}
        </div>
        <Tooltip tip={tip} width={width} />
      </div>
      <div aria-hidden="true" className="mt-1 grid grid-cols-4 text-[0.75rem] text-ink-3">
        {["0시", "6시", "12시", "18시"].map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
    </div>
  );
}
