import { useEffect, useState } from "react";
import { DAY_MS, dayIndex, dayIndexToTs, type Report } from "../analysis";
import { formatLongDay, formatSpan } from "../format";
import { useSession } from "../store/session";
import * as worker from "../worker/client";
import type { SpeakerSummary } from "../worker/client";
import { Popover } from "./Popover";
import { RangeSlider } from "./RangeSlider";
import { ScrollArea } from "./ScrollArea";
import { Segmented } from "./Segmented";
import { SpeakerToggleList } from "./SpeakerToggleList";

/** `days` before the last one, which counts as well: a month is 30 days. */
const PRESETS = [
  { label: "1년", days: 364 },
  { label: "6개월", days: 181 },
  { label: "3개월", days: 90 },
  { label: "1개월", days: 29 },
];

/**
 * One filter row above everything it scopes, so two charts can never be
 * showing different periods. A page that sets its own period hides that half.
 */
export function FilterBar({ report, period = true }: { report: Report; period?: boolean }) {
  const changeRange = useSession((s) => s.changeRange);

  const first = dayIndex(report.fullRange.from);
  const last = dayIndex(report.fullRange.to);
  const from = Math.max(first, dayIndex(report.range.from));
  const to = Math.min(last, dayIndex(report.range.to));

  const presets = PRESETS.filter((p) => p.days < last - first);
  const active =
    from === first && to === last ? 0 : to === last ? 1 + presets.findIndex((p) => last - p.days === from) : 0;
  const custom = active === 0 && !(from === first && to === last);

  const apply = (a: number, b: number) => {
    if (a <= first && b >= last) void changeRange(null);
    // Inclusive of the whole last day.
    else void changeRange({ from: dayIndexToTs(a), to: dayIndexToTs(b + 1) - 1 });
  };

  return (
    <div className="relative flex w-full flex-wrap items-center gap-2 sm:w-auto" data-export-hide="true">
      {period && presets.length > 0 && (
        <div className="w-full sm:w-auto">
          <Segmented
            label="기간"
            options={["전체", ...presets.map((p) => p.label)]}
            active={custom ? -1 : active}
            onChange={(i) => apply(i === 0 ? first : last - presets[i - 1].days, last)}
          />
        </div>
      )}
      {period && last > first && (
        <DateFilter
          key={`${from}-${to}`}
          first={first}
          last={last}
          from={from}
          to={to}
          custom={custom}
          onApply={apply}
        />
      )}
      <SpeakerFilter report={report} />
    </div>
  );
}

const toInput = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

function DateFilter({
  first,
  last,
  from,
  to,
  custom,
  onApply,
}: {
  first: number;
  last: number;
  from: number;
  to: number;
  custom: boolean;
  onApply: (from: number, to: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(toInput(from));
  const [end, setEnd] = useState(toInput(to));

  const a = Date.parse(start) / DAY_MS;
  const b = Date.parse(end) / DAY_MS;
  const valid = a <= b && a >= first && b <= last;

  return (
    <Popover
      trigger={custom ? formatSpan(from, to) : "날짜 선택"}
      label="날짜 선택"
      open={open}
      onOpenChange={setOpen}
      className="p-4 sm:w-80"
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setOpen(false);
          onApply(a, b);
        }}
      >
        <RangeSlider
          min={first}
          max={last}
          value={valid ? [a, b] : [from, to]}
          onChange={([s, e]) => {
            setStart(toInput(s));
            setEnd(toInput(e));
          }}
          format={formatLongDay}
        />
        {[
          { label: "시작", value: start, set: setStart },
          { label: "끝", value: end, set: setEnd },
        ].map((field) => (
          <label key={field.label} className="grid grid-cols-[2.5rem_1fr] items-center text-sm font-semibold">
            {field.label}
            <input
              type="date"
              required
              min={toInput(first)}
              max={toInput(last)}
              value={field.value}
              onChange={(e) => field.set(e.target.value)}
              className="min-h-11 w-full rounded-xl bg-paper-deep px-3 font-normal"
            />
          </label>
        ))}
        <button type="submit" disabled={!valid} className="btn btn-now">
          적용
        </button>
      </form>
    </Popover>
  );
}

/** Re-opens the same picker the reader saw before analysis. */
function SpeakerFilter({ report }: { report: Report }) {
  const changeExcluded = useSession((s) => s.changeExcluded);
  const [open, setOpen] = useState(false);
  const [speakers, setSpeakers] = useState<SpeakerSummary[] | null>(null);
  const [excluded, setExcluded] = useState<Set<number>>(() => new Set(report.excluded));

  // oxlint-disable-next-line react/set-state-in-effect -- the toggles follow the applied filter
  useEffect(() => setExcluded(new Set(report.excluded)), [report.excluded]);

  useEffect(() => {
    if (!open || speakers !== null) return;
    void worker
      .speakersOf(report.roomId)
      .then(setSpeakers)
      .catch(() => setSpeakers([]));
  }, [open, speakers, report.roomId]);

  const next = [...excluded].sort((a, b) => a - b);
  const changed = next.join(",") !== report.excluded.join(",");

  return (
    <Popover
      trigger={`대화자 ${report.order.length}명`}
      label="대화자"
      open={open}
      onOpenChange={setOpen}
      className="p-3 sm:w-72"
    >
      {speakers === null ? (
        <p className="px-2 py-4 text-center text-sm text-ink-3">불러오는 중</p>
      ) : (
        <>
          <ScrollArea axis="y" className="max-h-72 overflow-hidden">
            <SpeakerToggleList speakers={speakers} excluded={excluded} onChange={setExcluded} dense />
          </ScrollArea>
          <button
            type="button"
            disabled={!changed || excluded.size >= speakers.length}
            onClick={() => {
              setOpen(false);
              void changeExcluded(next);
            }}
            className="btn btn-now mt-3 w-full"
          >
            적용
          </button>
        </>
      )}
    </Popover>
  );
}
