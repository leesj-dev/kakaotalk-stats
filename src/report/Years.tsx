import { useEffect, useMemo, useState } from "react";
import { dayIndex, latestYears, yearsOf, yearWindows, type Report } from "../analysis";
import { Segmented } from "../components/Segmented";
import { Select } from "../components/Select";
import { formatSpan } from "../format";
import { useSession, yearsKey } from "../store/session";
import { Empty, Section } from "./Section";
import { Comparison } from "./years/Comparison";

/** One calendar year against another, over the same dates of each. */
export function Years({ report }: { report: Report }) {
  const all = yearsOf(report.fullRange);
  const [picked, setPicked] = useState<[number, number]>(() => latestYears(report.fullRange)!);
  const [whole, setWhole] = useState(false);
  const [failed, setFailed] = useState(false);
  const compareYears = useSession((s) => s.compareYears);
  const yearly = useSession((s) => s.yearly);

  const [before, after] = picked;
  const windows = useMemo(
    () => yearWindows(report.fullRange, before, after, whole),
    [report.fullRange, before, after, whole],
  );

  useEffect(() => {
    let stale = false;
    // oxlint-disable-next-line react/set-state-in-effect -- clear the old failure before asking again
    setFailed(false);
    compareYears(before, after, whole).catch(() => {
      if (!stale) setFailed(true);
    });
    return () => {
      stale = true;
    };
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- ask again when the room or its filters change
  }, [compareYears, before, after, whole, report.roomId, report.excluded]);

  const pick = (side: 0 | 1, year: number) => {
    const other = picked[1 - side];
    // Picking the year on the other side swaps the two.
    const next = [year, year === other ? picked[side] : other].sort((a, b) => a - b);
    setPicked([next[0], next[1]]);
  };

  // The last pair stays up, dimmed, while another is worked out.
  const data = yearly !== null && yearly.data.after.roomId === report.roomId ? yearly.data : null;
  const current = yearly?.key === yearsKey(report, before, after, whole);
  const spanOf = (side: "before" | "after") => formatSpan(dayIndex(windows[side].from), dayIndex(windows[side].to));

  return (
    <Section>
      <div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          {all.length > 2 && (
            <div className="flex items-center gap-2.5">
              {([0, 1] as const).map((side) => (
                <Select
                  key={side}
                  label={side === 0 ? "앞선 해" : "나중 해"}
                  options={all.map((y) => ({ value: y, label: `${y}년` }))}
                  value={picked[side]}
                  onChange={(y) => pick(side, y)}
                />
              ))}
            </div>
          )}
          {windows.uneven && windows.aligned && (
            <Segmented
              label="비교할 기간"
              options={["같은 날짜만", "한 해 전체"]}
              active={whole ? 1 : 0}
              onChange={(i) => setWhole(i === 1)}
            />
          )}
        </div>
        <p
          className={[
            "text-[0.9375rem] leading-relaxed text-ink-2",
            all.length > 2 || (windows.uneven && windows.aligned) ? "mt-4" : "",
          ].join(" ")}
        >
          {spanOf("before")}과 {spanOf("after")}을 비교합니다.
          {!windows.aligned && " 두 해에 겹치는 날짜가 없어 기록된 기간 전체를 씁니다."}
          {windows.aligned && whole && windows.uneven && " 기간의 길이가 달라 합계는 그대로 견주기 어렵습니다."}
        </p>
      </div>

      {failed && <Empty>저장된 대화를 불러오지 못했습니다.</Empty>}
      {!failed && data === null && (
        <p role="status" className="text-ink-3">
          두 해를 계산하는 중
        </p>
      )}
      {!failed && data !== null && (
        <div className="transition-opacity duration-200" style={{ opacity: current ? 1 : 0.5 }} aria-busy={!current}>
          <Comparison data={data} />
        </div>
      )}
    </Section>
  );
}
