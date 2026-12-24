import type { BuzzReport, BuzzWord } from "../analysis";
import { useMeasure } from "../charts/useMeasure";
import { monthTicks } from "./format";
import { count } from "./useSpeakers";

const LANE = 114;
const BUBBLE = 104;
const TOPIC_LANE = 40;
/** Below this a bubble is too narrow to hold its own label, so each word gets a row. */
const COMPACT = 640;
const SHOWN = 10;

interface Placed {
  word: BuzzWord;
  left: number;
  width: number;
  lane: number;
  /** the label sits to the left, or hangs from the right end, when it would run off the chart */
  fromRight: boolean;
  /** the label does not fit inside */
  spills: boolean;
}

/** Hangul is about one em wide, Latin and digits a little over half. */
const textWidth = (text: string, size: number) =>
  [...text].reduce((w, c) => w + (/[ㄱ-힣]/.test(c) ? size * 0.95 : size * 0.6), 0);

/** With `beside`, a label too long for its bubble goes next to it rather than across its edge. */
function place(
  words: BuzzWord[],
  width: number,
  periods: number,
  labelOf: (w: BuzzWord) => number,
  beside = false,
): Placed[] {
  const ends: number[] = [];
  return [...words]
    .sort((a, b) => a.since - b.since || b.until - a.until)
    .map((word) => {
      const left = (word.since / periods) * width;
      const own = Math.max(24, ((word.until - word.since + 1) / periods) * width - 6);
      const label = labelOf(word);
      const spills = label > own;
      const reach = spills && beside ? own + label : Math.max(own, label);
      const fromRight = spills && left + reach > width;
      const start = fromRight ? Math.max(0, left + own - reach) : left;
      const end = fromRight ? left + own : left + reach;
      let lane = ends.findIndex((e) => e + 6 <= start);
      if (lane < 0) lane = ends.length;
      ends[lane] = end;
      return { word, left, width: own, lane, fromRight, spills };
    });
}

/** Buzzwords as bubbles as long as the craze lasted, with their weekly use inside. */
export function BuzzTimeline({ buzz, onSelect }: { buzz: BuzzReport; onSelect: (word: string) => void }) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const periods = buzz.periods;
  const now = new Set(buzz.current);
  const words = [...buzz.current, ...buzz.past].sort((a, b) => b.score - a.score).slice(0, SHOWN);

  if (periods === null || (words.length === 0 && buzz.topics.length === 0)) {
    return (
      <p className="rounded-2xl bg-paper-deep px-5 py-6 text-[0.9375rem] text-ink-2">
        {periods === null ? "6주 이상의 대화가 필요합니다." : "찾은 유행어가 없습니다."}
      </p>
    );
  }

  const P = periods.keys.length;
  const compact = width < COMPACT;
  const placed = place(words, width, P, (w) => 28 + textWidth(w.word, 19) + 44, !compact);
  const lanes = Math.max(0, ...placed.map((p) => p.lane + 1));
  const topics = place(buzz.topics.slice(0, 8), width, P, (w) => 26 + textWidth(w.word, 14));
  const topicLanes = Math.max(0, ...topics.map((p) => p.lane + 1));
  const wordsHeight = compact ? placed.length * 83 : lanes * LANE;

  return (
    <div ref={ref} className="relative" style={{ height: 32 + wordsHeight + topicLanes * TOPIC_LANE }}>
      {monthTicks(periods, width).map((t) => (
        <div
          key={t.at}
          className="absolute inset-y-0 border-l border-rule pl-2 text-[0.8125rem] leading-5 text-ink-3"
          style={{ left: `${t.at * 100}%` }}
        >
          {t.label}
        </div>
      ))}

      {placed.map(({ word, left, width: own, lane, fromRight, spills }, row) => {
        const current = now.has(word);
        const bars = word.uses.slice(word.since, word.until + 1);
        const top = Math.max(1, ...bars);
        const inside = !compact && !spills;
        const inset = compact ? 0 : spills ? own + 10 : 14;
        const label = (
          <span
            className={[
              "absolute z-10 flex items-baseline gap-2 whitespace-nowrap",
              compact ? "top-0" : "top-3",
              current && inside ? "text-now-ink" : "text-ink",
            ].join(" ")}
            style={fromRight ? { right: inset } : { left: inset }}
          >
            <strong className="text-[1.1875rem] font-extrabold tracking-[-0.01em]">{word.word}</strong>
            <span className={["text-[0.8125rem]", current && inside ? "text-now-ink-2" : "text-ink-3"].join(" ")}>
              {count(word.total)}번
            </span>
          </span>
        );
        return (
          <button
            key={word.stem}
            type="button"
            onClick={() => onSelect(word.word)}
            aria-label={`${word.word}, ${count(word.total)}번, ${word.people.length}명${current ? ", 지금 유행" : ""}`}
            className="absolute block text-left"
            style={{ left, width: own, top: 32 + (compact ? row * 83 : lane * LANE), height: compact ? 72 : BUBBLE }}
          >
            {label}
            <span
              className={[
                "absolute inset-x-0 bottom-0 flex items-end gap-px overflow-hidden sm:gap-[3px]",
                compact ? "h-11" : "h-full",
                own < 48 ? "px-1.5" : compact ? "px-2.5" : "px-3.5",
                current ? "bubble-now bg-now" : "bubble bg-paper-deep",
              ].join(" ")}
              // The full corner would cut into the bars of a bubble this small.
              style={compact ? { borderRadius: current ? "12px 12px 4px 12px" : "4px 12px 12px 12px" } : undefined}
            >
              {bars.map((n, i) => (
                <span
                  key={i}
                  className={["flex-1 rounded-t-[3px]", current ? "bg-now-mark" : "bg-mark-strong"].join(" ")}
                  style={{ height: n === 0 ? 0 : Math.max(3, (n / top) * (compact ? 34 : 48)) }}
                />
              ))}
            </span>
          </button>
        );
      })}

      {topics.map(({ word, left, width: own, lane, fromRight }) => (
        <button
          key={word.stem}
          type="button"
          onClick={() => onSelect(word.word)}
          className="absolute min-h-8 whitespace-nowrap rounded-full bg-paper-inset px-3 text-sm hover:bg-rule-strong"
          style={{
            ...(fromRight ? { right: Math.max(0, width - left - own) } : { left }),
            top: 36 + wordsHeight + lane * TOPIC_LANE,
          }}
        >
          {word.word}
        </button>
      ))}
    </div>
  );
}

export function BuzzLegend({ buzz }: { buzz: BuzzReport }) {
  const items = [
    { label: "지금 유행", show: buzz.current.length > 0, className: "bubble-now bg-now" },
    { label: "지난 유행", show: buzz.past.length > 0, className: "bubble bg-paper-deep" },
    { label: "화제", show: buzz.topics.length > 0, className: "rounded-full bg-rule-strong" },
  ].filter((i) => i.show);
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-2">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={`h-3.5 w-[1.125rem] ${i.className}`} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}
