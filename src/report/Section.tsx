import type { ReactNode } from "react";

export interface SectionProps {
  id: string;
  numeral: string;
  title: string;
  lede?: string;
  children: ReactNode;
}

/**
 * A chapter opener: oversized numeral, rule, title, standfirst.
 *
 * The report is laid out as a magazine rather than a dashboard grid, which is
 * also why it survives a 375 px screen — an editorial column collapses, a
 * percentage-flexbox dashboard does not. v1 set `min-width: 1180px` and
 * redirected phones to a different page.
 */
export function Section({ id, numeral, title, lede, children }: SectionProps) {
  return (
    <section id={id} className="scroll-mt-20 border-t border-ink pt-6 sm:scroll-mt-24">
      <header className="mb-10 flex flex-col gap-5 sm:mb-12 sm:flex-row sm:items-baseline sm:gap-8">
        <p className="display shrink-0 text-[2.6rem] leading-none text-rule-strong sm:text-[3.4rem]">
          {numeral}
        </p>
        <div className="min-w-0 flex-1">
          <h2 className="display text-[1.9rem] sm:text-[2.5rem]">{title}</h2>
          {lede !== undefined && (
            <p className="mt-3 max-w-[58ch] text-[0.9rem] leading-[1.85] text-ink-2">{lede}</p>
          )}
        </div>
      </header>
      <div className="space-y-14 sm:space-y-16">{children}</div>
    </section>
  );
}

/** Two columns on wide screens, one on narrow. The report's only layout unit. */
export function Split({
  children,
  ratio = "1fr 1fr",
}: {
  children: ReactNode;
  ratio?: string;
}) {
  return (
    <div
      className="grid gap-12 lg:grid-cols-[var(--split)] lg:gap-14"
      style={{ "--split": ratio } as React.CSSProperties}
    >
      {children}
    </div>
  );
}
