import type { ReactNode } from "react";
import { Swatch } from "../charts/Swatch";

/** Vertical rhythm between the figures of one report page. */
export function Section({ children }: { children: ReactNode }) {
  return <div className="space-y-13 sm:space-y-16">{children}</div>;
}

/** Figures two to a row on wide screens, stacked on narrow ones. */
export function Pair({ children }: { children: ReactNode }) {
  return <div className="grid gap-13 lg:grid-cols-2 lg:gap-14 [&>*]:min-w-0">{children}</div>;
}

/** Said in place of a page the range has nothing for. */
export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl bg-paper-deep px-5 py-6 text-[0.9375rem] text-ink-2">{children}</p>;
}

/** Who the block below is about, where each person gets their own. */
export function SpeakerHeading({ name, color, className }: { name: string; color: string; className: string }) {
  return (
    <p className={`flex items-center gap-2 text-sm font-semibold ${className}`}>
      <Swatch color={color} />
      {name}
    </p>
  );
}
