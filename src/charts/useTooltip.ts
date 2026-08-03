import { useCallback, useState, type ReactNode } from "react";

export interface TooltipState {
  x: number;
  y: number;
  content: ReactNode;
}

/**
 * One positioned panel per chart. Tooltips enhance — the same numbers are
 * always reachable from the figure's table twin, so a touch device loses
 * nothing by not having hover.
 */
export function useTooltip() {
  const [tip, setTip] = useState<TooltipState | null>(null);
  const hide = useCallback(() => setTip(null), []);
  const show = useCallback((x: number, y: number, content: ReactNode) => {
    setTip({ x, y, content });
  }, []);
  return { tip, show, hide };
}
