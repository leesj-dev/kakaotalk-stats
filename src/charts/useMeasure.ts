import { useEffect, useRef, useState } from "react";

/**
 * Element width, observed rather than measured off `window`.
 *
 * v1 had eight separate unthrottled `window.addEventListener("resize")`
 * handlers each calling `setState(window.innerWidth)`, so dragging a window edge
 * re-rendered every chart on every frame.
 */
export function useMeasure<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = ref.current;
    if (element === null) return;

    let frame = 0;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width ?? 0;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setWidth(next));
    });
    observer.observe(element);
    setWidth(element.getBoundingClientRect().width);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  return [ref, width];
}
