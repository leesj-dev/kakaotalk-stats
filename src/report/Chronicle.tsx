import type { ChronicleEvent, Report } from "../analysis";
import { dayIndexToParts } from "../analysis/dates";
import { Figure } from "../charts/Figure";
import { count } from "./useSpeakers";

const NAMES_SHOWN = 5;
const DONE = { joined: "들어옴", left: "나감", removed: "내보내짐" } as const;

/** What happened, and the line under it. */
function wordsFor(e: ChronicleEvent, nameOf: (s: number) => string): { title: string; detail?: string } {
  switch (e.kind) {
    case "first":
      return { title: "첫 대화", detail: `먼저 말한 사람 ${nameOf(e.speaker)}` };
    case "busy":
      return {
        title: `하루에 ${count(e.messages)}개`,
        detail: `그 무렵 하루의 ${e.ratio.toFixed(1)}배${e.words.length === 0 ? "" : `, 그날의 단어 ${e.words.join(", ")}`}`,
      };
    case "buzz":
      return { title: `유행어 ‘${e.word}’ 시작`, detail: `가장 많이 쓴 사람 ${nameOf(e.speaker)}` };
    case "resumed":
      return { title: `${count(e.days)}일 침묵이 끝남`, detail: `먼저 말한 사람 ${nameOf(e.speaker)}` };
    case "member": {
      const more = e.names.length - NAMES_SHOWN;
      return { title: `${e.names.slice(0, NAMES_SHOWN).join(", ")}${more > 0 ? ` 외 ${more}명` : ""} ${DONE[e.action]}` };
    }
  }
}

function dateOf(e: ChronicleEvent): string {
  const { month, date } = dayIndexToParts(e.day);
  if (e.kind === "buzz") return e.unit === "month" ? `${month}월` : `${month}월 ${date}일 주`;
  return `${month}월 ${date}일`;
}

/** The room's history down one line, a year at a time. */
export function Chronicle({ report }: { report: Report }) {
  const years = new Map<number, ChronicleEvent[]>();
  for (const e of report.chronicle) {
    const { year } = dayIndexToParts(e.day);
    years.set(year, [...(years.get(year) ?? []), e]);
  }
  if (report.chronicle.length < 2) return null;

  return (
    <Figure title="대화방 연대기">
      <div className="space-y-8">
        {[...years].map(([year, events]) => (
          <section key={year}>
            <h3 className="display mb-3 text-xl">{year}년</h3>
            <ol>
              {events.map((e, i) => {
                const { title, detail } = wordsFor(e, (s) => report.speakers[s]);
                return (
                  <li key={i} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-4 border-b border-rule py-3">
                    <span className="tnum text-sm leading-6 text-ink-3">{dateOf(e)}</span>
                    <span className="min-w-0">
                      <span className="block break-words font-semibold">{title}</span>
                      {detail !== undefined && <span className="mt-0.5 block text-sm text-ink-3">{detail}</span>}
                    </span>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>
    </Figure>
  );
}
