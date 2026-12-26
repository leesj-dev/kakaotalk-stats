import { ScrollArea as Base } from "@base-ui/react/scroll-area";
import { useLayoutEffect, useRef, type ReactNode } from "react";

const THUMB = "rounded-full bg-mark transition-colors group-hover/bar:bg-mark-strong group-active/bar:bg-mark-strong";

/**
 * A scrolling box with the app's own scrollbar in place of the system one.
 *
 * Sideways the bar shows whenever there is more to see, because nothing else
 * says a chart goes on. Down a list it shows on hover and while scrolling.
 */
export function ScrollArea({
  children,
  className,
  axis = "x",
  endOf,
}: {
  children: ReactNode;
  className?: string;
  axis?: "x" | "y";
  /** Width of a timeline inside. Starts at its latest end, and returns there when the width changes. */
  endOf?: number;
}) {
  const viewport = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (endOf !== undefined && viewport.current !== null) viewport.current.scrollLeft = endOf;
  }, [endOf]);

  return (
    <Base.Root className={`relative min-w-0 ${className ?? ""}`}>
      <Base.Viewport
        ref={viewport}
        data-scroll-viewport=""
        className={
          axis === "x"
            ? "overscroll-x-contain rounded-md data-has-overflow-x:pb-4"
            : "max-h-[inherit] overscroll-contain rounded-md"
        }
      >
        <Base.Content style={axis === "y" ? { minWidth: 0 } : undefined}>{children}</Base.Content>
      </Base.Viewport>
      {axis === "x" ? (
        <Base.Scrollbar
          orientation="horizontal"
          data-export-hide="true"
          className="group/bar flex h-3 touch-none select-none items-end"
        >
          <Base.Thumb className={`h-1.5 group-hover/bar:h-2 ${THUMB}`} />
        </Base.Scrollbar>
      ) : (
        <Base.Scrollbar
          data-export-hide="true"
          className="group/bar flex w-3 touch-none select-none justify-end opacity-0 transition-opacity data-hovering:opacity-100 data-scrolling:opacity-100"
        >
          <Base.Thumb className={`w-1.5 group-hover/bar:w-2 ${THUMB}`} />
        </Base.Scrollbar>
      )}
    </Base.Root>
  );
}
