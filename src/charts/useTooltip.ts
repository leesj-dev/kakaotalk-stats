import { useCallback, useState, type MouseEvent, type ReactNode, type RefObject } from "react";

export interface TooltipState {
  x: number;
  y: number;
  content: ReactNode;
}

/**
 * One positioned panel per chart. Tooltips enhance — the same numbers are
 * always reachable from the figure's table twin, so a touch device loses
 * nothing by not having hover.
 *
 * It opens at the pointer; `x` holds it over the column being pointed at.
 */
export function useTooltip(frame: RefObject<HTMLElement | null>) {
  const [tip, setTip] = useState<TooltipState | null>(null);
  const hide = useCallback(() => setTip(null), []);
  const show = useCallback(
    (e: MouseEvent, content: ReactNode, x?: number) => {
      const box = frame.current?.getBoundingClientRect();
      if (box !== undefined) setTip({ x: x ?? e.clientX - box.left, y: e.clientY - box.top, content });
    },
    [frame],
  );
  return { tip, show, hide };
}
