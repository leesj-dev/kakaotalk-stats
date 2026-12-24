import { Popover as Base } from "@base-ui/react/popover";
import type { ReactNode } from "react";

/** The surface everything that opens over the page shares. */
export const PANEL =
  "rounded-2xl border border-rule bg-paper text-ink shadow-xl shadow-black/10 outline-none transition-[opacity,translate] duration-150 ease-out data-starting-style:-translate-y-1 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none";

/** A button and the panel it opens. On a phone the panel spans the page. */
export function Popover({
  trigger,
  label,
  open,
  onOpenChange,
  className,
  children,
}: {
  trigger: ReactNode;
  label: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  className: string;
  children: ReactNode;
}) {
  return (
    <Base.Root open={open} onOpenChange={onOpenChange}>
      <Base.Trigger className="btn flex-1 sm:flex-none">{trigger}</Base.Trigger>
      <Base.Portal>
        <Base.Positioner sideOffset={8} align="end" collisionPadding={16} className="z-40">
          <Base.Popup aria-label={label} className={`${PANEL} w-(--available-width) ${className}`}>
            {children}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}
