import { useEffect, useState } from "react";
import { DAY_MS, dayIndex, dayIndexToTs, type Report } from "../analysis";
import { dayIndexToParts } from "../analysis/dates";
import { formatDay, formatLongDay, formatSpan } from "../format";
import { useSession } from "../store/session";
import * as worker from "../worker/client";
import type { SpeakerSummary } from "../worker/client";
import { Calendar } from "./Calendar";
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

/** The calendar works in local dates; a day index is a date without a time zone. */
const toDate = (day: number) => {
  const { year, month, date } = dayIndexToParts(day);
  return new Date(year, month - 1, date);
};
const toDay = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;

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
  const [[start, end], setRange] = useState<[number, number]>([from, to]);
  /** Which end the next day pressed in the calendar sets. */
  const [picking, setPicking] = useState<0 | 1>(0);
  const [month, setMonth] = useState(() => toDate(from));

  const pick = (day: number) => {
    // An end picked past the other one takes it along.
    setRange(picking === 0 ? [day, Math.max(day, end)] : [Math.min(day, start), day]);
    setPicking(picking === 0 ? 1 : 0);
  };

  return (
    <Popover
      trigger={custom ? formatSpan(from, to) : "날짜 선택"}
      label="날짜 선택"
      open={open}
      onOpenChange={setOpen}
      className="max-h-(--available-height) overflow-y-auto p-4 sm:w-80"
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setOpen(false);
          onApply(start, end);
        }}
      >
        <RangeSlider
          min={first}
          max={last}
          value={[start, end]}
          onChange={(range) => {
            setRange(range);
            setMonth(toDate(range[0] === start ? range[1] : range[0]));
          }}
          format={formatLongDay}
        />
        <div className="grid grid-cols-2 gap-2">
          {(["시작", "끝"] as const).map((label, i) => (
            <button
              key={label}
              type="button"
              aria-pressed={picking === i}
              onClick={() => {
                setPicking(i as 0 | 1);
                setMonth(toDate(i === 0 ? start : end));
              }}
              className="flex min-h-14 flex-col items-start justify-center rounded-xl border-2 border-transparent bg-paper-deep px-3 aria-pressed:border-ink"
            >
              <span className="text-[0.8125rem] text-ink-3">{label}</span>
              <span className="tnum text-sm font-semibold">{formatDay(i === 0 ? start : end)}</span>
            </button>
          ))}
        </div>
        <Calendar
          selected={{ from: toDate(start), to: toDate(end) }}
          onSelect={(_, day) => pick(toDay(day))}
          month={month}
          onMonthChange={setMonth}
          startMonth={toDate(first)}
          endMonth={toDate(last)}
          disabled={[{ before: toDate(first) }, { after: toDate(last) }]}
        />
        <button type="submit" className="btn btn-now">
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
