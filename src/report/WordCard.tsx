import { useRef } from "react";
import { dayIndex, dayIndexToParts, type Periods, type Report, type WordUse } from "../analysis";
import { seriesColor } from "../charts/palette";
import { RankedBars } from "../charts/RankedBars";
import { SaveImage } from "../charts/SaveImage";
import { Tooltip } from "../charts/Tooltip";
import { monthTicks } from "../charts/scale";
import { useMeasure } from "../charts/useMeasure";
import { useTooltip } from "../charts/useTooltip";
import { Avatar } from "../components/Avatar";
import { formatCount, formatPeriod, formatShortDay } from "../format";

const PEOPLE = 12;

/** One word: when it was used, who picked it up in what order, and who used it most. */
export function WordCard({
  report,
  use,
  periods,
  span,
  now = false,
  spellings,
}: {
  report: Report;
  use: WordUse;
  periods: Periods | null;
  /** when it was in fashion; omitted for a word that was only looked up */
  span?: string;
  now?: boolean;
  spellings?: Array<{ text: string; count: number }>;
}) {
  const card = useRef<HTMLElement>(null);
  const [ref, width] = useMeasure<HTMLDivElement>();
  const chart = useRef<HTMLDivElement>(null);
  const { tip, show, hide } = useTooltip(chart);
  const sameYear =
    dayIndexToParts(dayIndex(report.range.from)).year === dayIndexToParts(dayIndex(report.range.to)).year;
  const top = Math.max(1, ...use.uses);
  const byCount = [...use.people].sort((a, b) => b.count - a.count).slice(0, PEOPLE);
  const sub = now ? "text-now-ink-2" : "text-ink-3";

  return (
    <div className="space-y-11">
      <section
        ref={card}
        className={[
          "flex flex-col gap-6 px-5 py-6 sm:px-8 sm:py-8",
          now
            ? "rounded-[1.75rem_1.75rem_6px_1.75rem] bg-now text-now-ink"
            : "rounded-[6px_1.75rem_1.75rem_1.75rem] bg-paper-deep",
        ].join(" ")}
      >
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
          <div className="min-w-0">
            <h2 className="display text-[clamp(2.1rem,6vw,3.25rem)] leading-[1.1]">{use.word}</h2>
            {span !== undefined && <p className={`mt-2 ${sub}`}>{span}</p>}
          </div>
          <div className="flex items-center gap-2">
            <p className="display text-[1.6rem]">
              {formatCount(use.total)}번, {use.people.length}명
            </p>
            <SaveImage
              target={card}
              title={use.word}
              className={`hover:bg-black/8 ${now ? "" : "dark:hover:bg-white/10"}`}
            />
          </div>
        </div>

        {periods !== null && (
          <div ref={ref}>
            <div ref={chart} className="relative" onMouseLeave={hide}>
              <div
                role="img"
                aria-label={`${use.word}의 ${periods.unit === "week" ? "주별" : "월별"} 사용량`}
                className="flex h-40 items-end gap-px sm:h-48 sm:gap-1"
              >
                {use.uses.map((n, i) => (
                  <div
                    key={periods.keys[i]}
                    onMouseMove={(e) => show(e, `${formatPeriod(periods.unit, periods.keys[i])} ${formatCount(n)}번`)}
                    className="flex h-full flex-1 items-end"
                  >
                    <div
                      className="w-full rounded-t-[3px]"
                      style={{
                        height: n === 0 ? 3 : `max(4px, ${(n / top) * 100}%)`,
                        background:
                          n === 0
                            ? now
                              ? "var(--c-now-track)"
                              : "var(--c-mark)"
                            : now
                              ? "var(--c-now-mark)"
                              : "var(--c-mark-strong)",
                      }}
                    />
                  </div>
                ))}
              </div>
              <div className="text-ink">
                <Tooltip tip={tip} width={width} />
              </div>
            </div>
            <div className={`relative mt-2 h-5 text-[0.8125rem] ${sub}`}>
              {monthTicks(periods, width).map((t) => (
                <span
                  key={t.at}
                  className="absolute whitespace-nowrap"
                  style={{ left: `${Math.min(t.at, 0.95) * 100}%` }}
                >
                  {t.label}
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      <div className="grid gap-11 lg:grid-cols-2 lg:gap-14">
        <section>
          <h3 className="display mb-5 text-[1.375rem]">처음 쓴 순서</h3>
          <ol className="space-y-4">
            {use.people.slice(0, PEOPLE).map((p) => (
              <li key={p.speaker} className="flex items-start gap-3">
                <Avatar name={report.speakers[p.speaker]} color={seriesColor(report.slot[p.speaker])} />
                <div className="min-w-0 space-y-1">
                  <p className="truncate text-sm text-ink-2">{report.speakers[p.speaker]}</p>
                  <div className="flex flex-wrap items-end gap-x-2 gap-y-1">
                    <p className="bubble bg-paper-deep px-4 py-2.5 leading-normal">{p.text}</p>
                    <span className="pb-0.5 text-[0.8125rem] text-ink-3">{formatShortDay(p.ts, sameYear)}</span>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <div className="min-w-0 space-y-11">
          <section>
            <h3 className="display mb-5 text-[1.375rem]">사람별 사용</h3>
            <RankedBars
              data={byCount.map((p) => ({
                key: String(p.speaker),
                label: report.speakers[p.speaker],
                value: p.count,
                color: seriesColor(report.slot[p.speaker]),
              }))}
              format={(v) => `${formatCount(v)}번`}
            />
          </section>
          {spellings !== undefined && spellings.length > 1 && (
            <section>
              <h3 className="display mb-4 text-[1.375rem]">표기</h3>
              <ul className="space-y-2.5">
                {spellings.slice(0, 6).map((s) => (
                  <li key={s.text} className="flex justify-between gap-4">
                    <span>{s.text}</span>
                    <span className="tnum text-ink-3">{formatCount(s.count)}번</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
