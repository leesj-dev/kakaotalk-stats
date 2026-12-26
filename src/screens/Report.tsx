import { useEffect, useState } from "react";
import { dayIndex, yearsOf } from "../analysis";
import { ExportNameProvider } from "../charts/SaveImage";
import { Brand } from "../components/Brand";
import { FilterBar } from "../components/FilterBar";
import { formatSpan } from "../format";
import { Buzz } from "../report/Buzz";
import { Cards } from "../report/Cards";
import { Overview } from "../report/Overview";
import { People } from "../report/People";
import { Records } from "../report/Records";
import { Relations } from "../report/Relations";
import { Replies } from "../report/Replies";
import { Rhythm } from "../report/Rhythm";
import { Words } from "../report/Words";
import { Years } from "../report/Years";
import { useSession } from "../store/session";

const SECTIONS = [
  { id: "overview", label: "한눈에" },
  { id: "rhythm", label: "시간" },
  { id: "records", label: "기록" },
  { id: "people", label: "사람" },
  { id: "words", label: "단어" },
  { id: "buzz", label: "유행어" },
  { id: "relations", label: "관계" },
  { id: "replies", label: "답장" },
  { id: "years", label: "연도 비교" },
] as const;

type Section = (typeof SECTIONS)[number]["id"] | "cards";

export function Report() {
  const report = useSession((s) => s.report);
  const refreshing = useSession((s) => s.refreshing);
  const [section, setSection] = useState<Section>("overview");
  const [word, setWord] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- scroll to the top when the section changes
  }, [section]);

  if (report === null) return null;

  // One calendar year has nothing to be set against.
  const sections = SECTIONS.filter((s) => s.id !== "years" || yearsOf(report.fullRange).length > 1);

  const title =
    section === "overview"
      ? report.roomName
      : section === "cards"
        ? "결산 카드"
        : SECTIONS.find((s) => s.id === section)!.label;

  return (
    <div className="mx-auto flex max-w-[80rem] flex-col gap-x-11 px-4 pb-16 pt-6 sm:px-8 lg:grid lg:pt-0 lg:grid-cols-[11.875rem_minmax(0,1fr)]">
      {/* On a phone the tabs alone stay put; `contents` lets them stick to the page. */}
      <div className="contents lg:sticky lg:top-0 lg:flex lg:flex-col lg:gap-7 lg:self-start lg:pt-9">
        <div className="flex items-center justify-between lg:px-2">
          <Brand />
        </div>
        <nav
          aria-label="리포트"
          className="scroll-x sticky top-0 z-30 -mx-4 mb-4 mt-2 flex shrink-0 gap-1 bg-paper px-4 py-2 sm:-mx-8 sm:px-8 lg:static lg:m-0 lg:flex-col lg:overflow-visible lg:p-0"
        >
          {sections.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-current={section === s.id ? "page" : undefined}
              onClick={() => setSection(s.id)}
              className={[
                "min-h-11 shrink-0 rounded-[1.15rem] px-4 text-left text-[0.9375rem] transition-colors",
                section === s.id ? "bg-ink font-semibold text-paper" : "text-ink-2 hover:bg-paper-deep hover:text-ink",
              ].join(" ")}
            >
              {s.label}
            </button>
          ))}
        </nav>
        <button
          type="button"
          onClick={() => setSection("cards")}
          aria-current={section === "cards" ? "page" : undefined}
          className="btn btn-now hidden text-[0.9375rem] lg:flex"
        >
          결산 카드 만들기
        </button>
      </div>

      <div className="min-w-0">
        <header className="mb-9 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 bg-paper lg:sticky lg:top-0 lg:z-30 lg:-mx-px lg:mb-7 lg:px-px lg:pb-5 lg:pt-9">
          <div className="min-w-0">
            <h1 className="display text-[clamp(1.625rem,5vw,2.125rem)]">{title}</h1>
            {section === "overview" && (
              <p className="mt-1.5 text-[0.9375rem] text-ink-3">
                {formatSpan(dayIndex(report.overview.firstTs), dayIndex(report.overview.lastTs))}
              </p>
            )}
          </div>
          <FilterBar report={report} period={section !== "years"} />
        </header>

        {/* The old charts stay up, dimmed, while a new range is worked out. */}
        <div className="transition-opacity duration-200" style={{ opacity: refreshing ? 0.5 : 1 }}>
          <ExportNameProvider name={report.roomName}>
            {section === "overview" && (
              <Overview
                report={report}
                onSelectWord={(w) => {
                  setWord(w);
                  setSection("buzz");
                }}
                onOpenCards={() => setSection("cards")}
              />
            )}
            {section === "buzz" && <Buzz report={report} word={word} onSelect={setWord} />}
            {section === "words" && <Words report={report} />}
            {section === "people" && <People report={report} />}
            {section === "records" && <Records report={report} />}
            {section === "rhythm" && <Rhythm report={report} />}
            {section === "relations" && <Relations report={report} />}
            {section === "replies" && <Replies report={report} />}
            {section === "years" && <Years report={report} />}
          </ExportNameProvider>
          {section === "cards" && <Cards report={report} />}
        </div>
      </div>
    </div>
  );
}
