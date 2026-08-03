import { useCallback, useEffect, useRef, useState } from "react";

export interface RangeSliderProps {
  min: number;
  max: number;
  value: [number, number];
  /** Fires continuously while dragging — cheap UI updates only. */
  onInput?: (value: [number, number]) => void;
  /** Fires once on release — this is where the re-analysis goes. */
  onCommit: (value: [number, number]) => void;
  step?: number;
  format: (value: number) => string;
}

/**
 * Two thumbs over one track.
 *
 * Built from pointer events rather than two overlaid `<input type=range>`,
 * because the overlay trick makes the thumbs un-grabbable wherever they cross —
 * exactly the case someone hits when they narrow to a single week.
 */
export function RangeSlider({
  min,
  max,
  value,
  onInput,
  onCommit,
  step = 1,
  format,
}: RangeSliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<0 | 1 | null>(null);
  const [local, setLocal] = useState<[number, number]>(value);

  useEffect(() => {
    if (dragging === null) setLocal(value);
  }, [value, dragging]);

  const span = Math.max(1, max - min);
  const pct = (v: number) => ((v - min) / span) * 100;

  const valueAt = useCallback(
    (clientX: number) => {
      const box = trackRef.current?.getBoundingClientRect();
      if (box === undefined || box.width === 0) return min;
      const t = Math.min(1, Math.max(0, (clientX - box.left) / box.width));
      return min + Math.round((t * span) / step) * step;
    },
    [min, span, step],
  );

  useEffect(() => {
    if (dragging === null) return;

    const move = (e: PointerEvent) => {
      const raw = valueAt(e.clientX);
      setLocal((prev) => {
        const next: [number, number] = [...prev] as [number, number];
        next[dragging] = raw;
        // Let the thumbs pass each other instead of jamming at the crossover.
        if (next[0] > next[1]) next.reverse();
        onInput?.(next);
        return next;
      });
    };

    const up = () => {
      setDragging(null);
      setLocal((prev) => {
        onCommit(prev);
        return prev;
      });
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [dragging, valueAt, onCommit, onInput]);

  const nudge = (thumb: 0 | 1, delta: number) => {
    const next: [number, number] = [...local] as [number, number];
    next[thumb] = Math.min(max, Math.max(min, next[thumb] + delta * step));
    if (next[0] > next[1]) next.reverse();
    setLocal(next);
    onCommit(next);
  };

  return (
    <div className="flex w-full min-w-[12rem] items-center gap-3">
      <span className="shrink-0 text-[0.68rem] tabular-nums text-ink-3">{format(local[0])}</span>

      <div
        ref={trackRef}
        className="relative h-6 flex-1 cursor-pointer touch-none select-none"
        onPointerDown={(e) => {
          const v = valueAt(e.clientX);
          // Grab whichever thumb is nearer to where the reader pressed.
          const thumb = Math.abs(v - local[0]) <= Math.abs(v - local[1]) ? 0 : 1;
          const next: [number, number] = [...local] as [number, number];
          next[thumb] = v;
          if (next[0] > next[1]) next.reverse();
          setLocal(next);
          setDragging(thumb);
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
      >
        <span className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-rule" />
        <span
          className="absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-ink"
          style={{ left: `${pct(local[0])}%`, right: `${100 - pct(local[1])}%` }}
        />
        {([0, 1] as const).map((thumb) => (
          <button
            key={thumb}
            type="button"
            role="slider"
            aria-label={thumb === 0 ? "시작" : "끝"}
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuenow={local[thumb]}
            aria-valuetext={format(local[thumb])}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                nudge(thumb, -1);
              } else if (e.key === "ArrowRight") {
                e.preventDefault();
                nudge(thumb, 1);
              }
            }}
            className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink bg-paper transition-transform hover:scale-110"
            style={{ left: `${pct(local[thumb])}%` }}
          />
        ))}
      </div>

      <span className="shrink-0 text-[0.68rem] tabular-nums text-ink-3">{format(local[1])}</span>
    </div>
  );
}
