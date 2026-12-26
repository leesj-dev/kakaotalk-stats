import { dayIndex, type Adoption, type Report } from "../analysis";
import { DataRow, DataTable } from "../charts/DataTable";
import { Figure } from "../charts/Figure";
import { formatCount, formatLongDay } from "../format";

const PAIRS_SHOWN = 8;
const WORDS_SHOWN = 6;

/** Whose words turned up in whose messages later. */
export function Influence({ report }: { report: Report }) {
  const adoptions = report.influence?.adoptions ?? [];
  if (adoptions.length === 0) return null;
  const nameOf = (s: number) => report.speakers[s];

  const pairs = new Map<string, Adoption[]>();
  for (const a of adoptions) {
    const key = `${a.from} ${a.to}`;
    pairs.set(key, [...(pairs.get(key) ?? []), a]);
  }
  const shown = [...pairs.values()]
    .sort((a, b) => b.length - a.length || b[0].score - a[0].score)
    .slice(0, PAIRS_SHOWN);

  return (
    <Figure
      title="말투가 옮은 경로"
      note="한 사람이 먼저 쓰던 말을, 안 쓰던 사람이 나중에 꾸준히 쓰기 시작한 경우입니다. 순서로 추정한 것이라 밖에서 유행한 말을 따로 배웠을 수도 있습니다."
      views={[
        {
          id: "chart",
          label: "카드",
          render: () => (
            <ul className="grid gap-3 sm:grid-cols-2">
              {shown.map((words) => (
                <li key={`${words[0].from} ${words[0].to}`} className="min-w-0 rounded-2xl bg-paper-deep px-5 py-4">
                  <p className="break-words font-bold">
                    {nameOf(words[0].from)} <span aria-label="에서">→</span> {nameOf(words[0].to)}
                  </p>
                  <ul className="mt-2.5 flex flex-wrap gap-2">
                    {words.slice(0, WORDS_SHOWN).map((a) => (
                      <li key={a.word} className="bubble flex max-w-full items-baseline gap-2 bg-paper px-3.5 py-2">
                        <span className="truncate font-semibold">{a.word}</span>
                        <span className="tnum shrink-0 text-[0.8125rem] text-ink-3">{formatCount(a.uses)}번</span>
                      </li>
                    ))}
                  </ul>
                  {words.length > WORDS_SHOWN && (
                    <p className="mt-2 text-sm text-ink-3">그 외 {words.length - WORDS_SHOWN}개</p>
                  )}
                </li>
              ))}
            </ul>
          ),
        },
        {
          id: "table",
          label: "표",
          render: () => (
            <DataTable
              head={["말", "먼저 쓴 사람", "그때까지 쓴 횟수", "나중에 쓴 사람", "쓰기 시작한 날", "그 뒤로 쓴 횟수"]}
            >
              {adoptions.map((a) => (
                <DataRow
                  key={`${a.word} ${a.to}`}
                  cells={[
                    a.word,
                    nameOf(a.from),
                    `${formatCount(a.heard)}번`,
                    nameOf(a.to),
                    formatLongDay(dayIndex(a.ts)),
                    `${formatCount(a.uses)}번`,
                  ]}
                />
              ))}
            </DataTable>
          ),
        },
      ]}
    />
  );
}
