import { formatDay } from "../analysis";
import { dayIndex } from "../analysis/dates";
import { FilterBar } from "../components/FilterBar";
import { SectionNav, type NavItem } from "../components/SectionNav";
import { ExportButton } from "../components/ExportButton";
import { ExportNameProvider } from "../charts/Figure";
import { Overview } from "../report/Overview";
import { People } from "../report/People";
import { Relations } from "../report/Relations";
import { Replies } from "../report/Replies";
import { Rhythm } from "../report/Rhythm";
import { Words } from "../report/Words";
import { useSession } from "../store/session";

const NAV: NavItem[] = [
  { id: "overview", numeral: "00", label: "한눈에" },
  { id: "rhythm", numeral: "01", label: "리듬" },
  { id: "people", numeral: "02", label: "사람들" },
  { id: "words", numeral: "03", label: "말" },
  { id: "relations", numeral: "04", label: "관계" },
  { id: "replies", numeral: "05", label: "답장" },
];

export function Report() {
  const report = useSession((s) => s.report);
  const refreshing = useSession((s) => s.refreshing);
  if (report === null) return null;

  return (
    <div className="mx-auto max-w-[78rem] px-5 sm:px-8">
      <FilterBar report={report} />

      <div className="grid gap-12 xl:grid-cols-[1fr_10rem] xl:gap-14">
        <div
          id="report-body"
          className="min-w-0 transition-opacity duration-200"
          // Hold the previous render at reduced opacity while a range change
          // recomputes: a skeleton flash costs more than the wait it hides.
          style={{ opacity: refreshing ? 0.55 : 1 }}
        >
          <header
            id="report-masthead"
            className="py-12 sm:py-16"
          >
            <h1 className="display mt-5 text-[clamp(2.4rem,8vw,4.6rem)]">{report.roomName}</h1>
            <p className="mt-5 text-lg text-ink-2">
              {formatDay(dayIndex(report.overview.firstTs))} ~ {formatDay(dayIndex(report.overview.lastTs))}
            </p>
            <div className="mt-7">
              {/* Each figure also carries its own save button; this one takes
                  the whole report in a single tall image. */}
              <ExportButton
                targetId="report-body"
                filename={`${report.roomName} 리포트`}
              />
            </div>
            {report.skippedLines > 20 && (
              <p className="mt-6 max-w-[62ch] rounded-sm border border-rule bg-paper-deep px-4 py-3 text-[0.78rem] text-ink-2">
                읽지 못한 줄이 {report.skippedLines.toLocaleString("ko-KR")}개 있습니다. 대화 파일이 중간에 잘렸거나, 아직 모르는 형식이 섞여 있을 수
                있습니다.
              </p>
            )}
          </header>

          <ExportNameProvider name={report.roomName}>
            <div className="space-y-20 pb-24 sm:space-y-28">
              <Overview report={report} />
              <Rhythm report={report} />
              <People report={report} />
              <Words report={report} />
              <Relations report={report} />
              <Replies report={report} />
            </div>
          </ExportNameProvider>
        </div>

        <div className="hidden xl:block">
          <div className="pt-32">
            <SectionNav items={NAV} />
          </div>
        </div>
      </div>
    </div>
  );
}
