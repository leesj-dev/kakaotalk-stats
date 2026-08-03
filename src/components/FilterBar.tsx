import { useEffect, useMemo, useRef, useState } from "react";
import type { Range, Report } from "../analysis";
import { formatDay } from "../analysis";
import { dayIndex, dayIndexToTs, DAY_MS } from "../analysis/dates";
import { useSession } from "../store/session";
import * as worker from "../worker/client";
import type { SpeakerSummary } from "../worker/client";
import { RangeSlider } from "./RangeSlider";
import { SpeakerToggleList } from "./SpeakerToggleList";

const PRESETS = [
  { id: "all", label: "전체", days: null },
  { id: "y1", label: "1년", days: 365 },
  { id: "m6", label: "6개월", days: 182 },
  { id: "m3", label: "3개월", days: 91 },
  { id: "m1", label: "1개월", days: 30 },
] as const;

/**
 * One filter row above everything it scopes.
 *
 * Not per-chart controls: every figure below re-renders against the same slice,
 * so two charts can never be showing different periods.
 */
export function FilterBar({ report }: { report: Report }) {
  const changeRange = useSession((s) => s.changeRange);
  const changeExcluded = useSession((s) => s.changeExcluded);

  const firstDay = useMemo(() => dayIndex(report.fullRange.from), [report.fullRange.from]);
  const lastDay = useMemo(() => dayIndex(report.fullRange.to), [report.fullRange.to]);
  const spanDays = lastDay - firstDay;

  const [days, setDays] = useState<[number, number]>([firstDay, lastDay]);
  const [preset, setPreset] = useState<string>("all");

  useEffect(() => {
    setDays([firstDay, lastDay]);
    setPreset("all");
  }, [firstDay, lastDay]);

  const applyDays = ([from, to]: [number, number], id: string) => {
    setDays([from, to]);
    setPreset(id);
    if (from === firstDay && to === lastDay) {
      void changeRange(null);
      return;
    }
    const range: Range = {
      from: dayIndexToTs(from),
      // Inclusive of the whole last day.
      to: dayIndexToTs(to) + DAY_MS - 1,
    };
    void changeRange(range);
  };

  const available = PRESETS.filter((p) => p.days === null || p.days < spanDays);

  return (
    <div className="sticky top-14 z-30 -mx-5 border-b border-rule bg-paper/85 px-5 py-2.5 backdrop-blur-md sm:top-16 sm:-mx-8 sm:px-8">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {available.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => applyDays(option.days === null ? [firstDay, lastDay] : [Math.max(firstDay, lastDay - option.days), lastDay], option.id)}
              aria-pressed={preset === option.id}
              className={[
                "rounded-full border px-3 py-1 text-[0.75rem] transition-colors",
                preset === option.id ? "border-ink bg-ink text-paper" : "border-rule text-ink-2 hover:border-ink hover:text-ink",
              ].join(" ")}
            >
              {option.label}
            </button>
          ))}
        </div>

        {spanDays > 1 && (
          <div className="order-last w-full min-w-0 sm:order-none sm:w-auto sm:flex-1">
            <RangeSlider
              min={firstDay}
              max={lastDay}
              value={days}
              onInput={setDays}
              onCommit={(next) => applyDays(next, "custom")}
              format={formatDay}
            />
          </div>
        )}

        <div className="ml-auto flex items-center gap-3">
          <SpeakerFilter
            report={report}
            onChange={changeExcluded}
          />
        </div>
      </div>
    </div>
  );
}

/** Re-opens the same picker the reader saw before analysis. */
function SpeakerFilter({ report, onChange }: { report: Report; onChange: (excluded: number[]) => void }) {
  const [open, setOpen] = useState(false);
  const [speakers, setSpeakers] = useState<SpeakerSummary[] | null>(null);
  const [excluded, setExcluded] = useState<Set<number>>(() => new Set(report.excluded));
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => setExcluded(new Set(report.excluded)), [report.excluded]);

  useEffect(() => {
    if (!open || speakers !== null) return;
    void worker
      .speakersOf(report.roomId)
      .then(setSpeakers)
      .catch(() => setSpeakers([]));
  }, [open, speakers, report.roomId]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (box.current !== null && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const changed = [...excluded].sort((a, b) => a - b).join(",") !== [...report.excluded].join(",");

  return (
    <div
      ref={box}
      className="relative"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="rounded-full border border-rule px-3 py-1 text-[0.75rem] text-ink-2 transition-colors hover:border-ink hover:text-ink"
      >
        대화자 {report.order.length}명{report.excluded.length > 0 && <span className="ml-1 text-ink-3">· {report.excluded.length} 제외</span>}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-40 mt-2 w-[17rem] rounded-sm border border-rule-strong bg-paper p-3 shadow-xl shadow-black/10">
          {speakers === null ? (
            <p className="px-2 py-4 text-center text-[0.78rem] text-ink-3">불러오는 중…</p>
          ) : (
            <>
              <p className="px-2 pb-2 text-[0.7rem] text-ink-3">분석에서 뺄 사람의 체크를 해제하세요.</p>
              <div className="max-h-64 overflow-y-auto">
                <SpeakerToggleList
                  speakers={speakers}
                  excluded={excluded}
                  onChange={setExcluded}
                  dense
                />
              </div>
              <button
                type="button"
                disabled={!changed}
                onClick={() => {
                  onChange([...excluded].sort((a, b) => a - b));
                  setOpen(false);
                }}
                className="mt-3 w-full rounded-sm border border-ink bg-ink py-1.5 text-[0.78rem] text-paper transition-opacity hover:opacity-85 disabled:opacity-30"
              >
                다시 분석
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
