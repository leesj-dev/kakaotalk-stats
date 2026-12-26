import type { Report } from "../analysis";
import { formatPeriod } from "../format";
import { BuzzTimeline } from "./BuzzTimeline";
import { WordCard } from "./WordCard";

export function Buzz({
  report,
  word,
  onSelect,
}: {
  report: Report;
  word: string | null;
  onSelect: (word: string) => void;
}) {
  const buzz = report.buzz;
  if (buzz === null) return null;
  const periods = buzz.periods;
  const now = new Set(buzz.current);
  const topics = new Set(buzz.topics);
  const all = [...buzz.current, ...buzz.past, ...buzz.topics];
  if (periods === null || all.length === 0) return <BuzzTimeline buzz={buzz} onSelect={onSelect} />;

  const selected = all.find((w) => w.word === word) ?? all[0];
  const chips = [...all].sort(
    (a, b) => Number(topics.has(a)) - Number(topics.has(b)) || a.since - b.since || a.until - b.until,
  );

  return (
    <div className="space-y-8">
      <ul className="flex flex-wrap gap-2.5" data-export-hide="true">
        {chips.map((w) => (
          <li key={w.stem}>
            <button
              type="button"
              aria-pressed={w === selected}
              onClick={() => onSelect(w.word)}
              className={[
                "min-h-11 px-4 font-semibold transition-colors",
                now.has(w) ? "bubble-now" : topics.has(w) ? "rounded-full" : "bubble",
                w === selected
                  ? "bg-ink text-paper"
                  : now.has(w)
                    ? "bg-now text-now-ink"
                    : "bg-paper-deep hover:bg-paper-inset",
              ].join(" ")}
            >
              {w.word}
            </button>
          </li>
        ))}
      </ul>
      <WordCard
        key={selected.stem}
        report={report}
        use={selected}
        periods={periods}
        now={now.has(selected)}
        span={`${formatPeriod(periods.unit, periods.keys[selected.since])} ~ ${now.has(selected) && report.range.to >= report.fullRange.to ? "현재" : formatPeriod(periods.unit, periods.keys[selected.until])}`}
        spellings={selected.spellings}
      />
    </div>
  );
}
