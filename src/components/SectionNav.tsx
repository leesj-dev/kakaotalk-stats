import { useEffect, useState } from "react";

export interface NavItem {
  id: string;
  numeral: string;
  label: string;
}

/**
 * A running index of the chapters, pinned beside the column on wide screens and
 * hidden on narrow ones (where the page is short enough to just scroll).
 */
export function SectionNav({ items }: { items: NavItem[] }) {
  const [active, setActive] = useState(items[0]?.id ?? "");

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) setActive(visible[0].target.id);
      },
      { rootMargin: "-20% 0px -70% 0px" },
    );

    for (const item of items) {
      const element = document.getElementById(item.id);
      if (element !== null) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [items]);

  return (
    <nav aria-label="리포트 목차" className="sticky top-32 hidden xl:block">
      <ol className="space-y-1.5 border-l border-rule pl-4">
        {items.map((item) => (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              className={[
                "flex items-baseline gap-2.5 py-1 text-[0.78rem] transition-colors",
                active === item.id ? "text-ink" : "text-ink-3 hover:text-ink-2",
              ].join(" ")}
            >
              <span className="w-5 shrink-0 text-[0.66rem] tabular-nums">{item.numeral}</span>
              <span>{item.label}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
