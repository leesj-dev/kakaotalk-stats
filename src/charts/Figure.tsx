import { useRef, useState, type ReactNode } from "react";
import { Segmented } from "../components/Segmented";
import { Legend, type LegendItem, type LegendSelection } from "./Legend";
import { SaveImage } from "./SaveImage";

export interface FigureView {
  id: string;
  label: string;
  /** Overrides the figure note while this view is showing. */
  note?: ReactNode;
  render: () => ReactNode;
}

interface FigureProps {
  title: string;
  /** Only what the chart cannot be read without. */
  note?: ReactNode;
  legend?: LegendItem[];
  /** Makes the legend a picker that isolates one series. */
  legendSelection?: LegendSelection;
  /**
   * Alternate renderings of the same figure — chart, bars, table. The last one
   * is conventionally the WCAG-clean table twin, because a tooltip may enhance
   * a value but never be the only way to reach it.
   */
  views?: FigureView[];
  /** A figure worth stating next to the title, or a key to the marks. */
  aside?: ReactNode;
  children?: ReactNode;
}

export function Figure({ title, note, legend, legendSelection, views, aside, children }: FigureProps) {
  const [active, setActive] = useState(0);
  const root = useRef<HTMLElement>(null);

  const current = views !== undefined && views.length > 0 ? views[Math.min(active, views.length - 1)] : null;

  return (
    <figure ref={root} className="min-w-0">
      <figcaption className="mb-5">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <h3 className="display text-[1.375rem]">{title}</h3>
          <div className="flex shrink-0 items-center gap-2">
            {aside !== undefined && <div className="text-sm text-ink-3">{aside}</div>}
            {views !== undefined && views.length > 1 && (
              <div data-export-hide="true">
                <Segmented
                  small
                  label={`${title} 보기`}
                  options={views.map((v) => v.label)}
                  active={Math.min(active, views.length - 1)}
                  onChange={setActive}
                />
              </div>
            )}
            <SaveImage target={root} title={title} className="text-ink-3 hover:bg-paper-deep hover:text-ink" />
          </div>
        </div>
        {(current?.note ?? note) !== undefined && (
          <p className="mt-1.5 text-sm leading-relaxed text-ink-3">{current?.note ?? note}</p>
        )}
      </figcaption>

      {legend !== undefined && legend.length >= 2 && <Legend items={legend} selection={legendSelection} />}

      <div>{current !== null ? current.render() : children}</div>
    </figure>
  );
}
