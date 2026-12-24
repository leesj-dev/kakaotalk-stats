import { useEffect, useMemo, useState } from "react";
import type { Range, Report, YearsReport, YearWord } from "../analysis";
import { EXPRESSIONS, formatReplyTime, latestYears, monthTotals, runningTotal, titleFloor, WEEKDAY_LABELS, yearsOf, yearWindows } from "../analysis";
import { dayIndex, dayIndexToParts, weekdayOf } from "../analysis/dates";
import { DataRow, DataTable, Figure, type LegendItem } from "../charts/Figure";
import { PairedBars } from "../charts/PairedBars";
import { seriesColor } from "../charts/palette";
import type { AxisTick } from "../charts/scale";
import { TrendLines, type TrendLinesProps } from "../charts/TrendLines";
import { Avatar } from "../components/Avatar";
import { Select } from "../components/Select";
import { Segmented } from "../components/Segmented";
import { useSession, yearsKey } from "../store/session";
import { formatSpan, hourName } from "./format";
import { MEASURES } from "./measures";
import { Empty, Pair, Section } from "./Section";
import { StatTile, TileRow } from "./StatTile";
import { count, pct } from "./useSpeakers";

/** Colour means a person everywhere else, so the two years are told apart by weight. */
const BEFORE = "var(--c-mark-strong)";
const AFTER = "var(--c-ink)";

const PEOPLE_SHOWN = 8;

/** One calendar year against another, over the same dates of each. */
export function Years({ report }: { report: Report }) {
  const all = yearsOf(report.fullRange);
  const [picked, setPicked] = useState<[number, number]>(() => latestYears(report.fullRange)!);
  const [whole, setWhole] = useState(false);
  const [failed, setFailed] = useState(false);
  const compareYears = useSession((s) => s.compareYears);
  const yearly = useSession((s) => s.yearly);

  const [before, after] = picked;
  const windows = useMemo(() => yearWindows(report.fullRange, before, after, whole), [report.fullRange, before, after, whole]);

  useEffect(() => {
    let stale = false;
    setFailed(false);
    compareYears(before, after, whole).catch(() => {
      if (!stale) setFailed(true);
    });
    return () => {
      stale = true;
    };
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
            <Segmented label="비교할 기간" options={["같은 날짜만", "한 해 전체"]} active={whole ? 1 : 0} onChange={(i) => setWhole(i === 1)} />
          )}
        </div>
        <p className={["text-[0.9375rem] leading-relaxed text-ink-2", all.length > 2 || (windows.uneven && windows.aligned) ? "mt-4" : ""].join(" ")}>
          {spanOf("before")}과 {spanOf("after")}을 비교합니다.
          {!windows.aligned && " 두 해에 겹치는 날짜가 없어 기록된 기간 전체를 씁니다."}
          {windows.aligned && whole && windows.uneven && " 기간의 길이가 달라 합계는 그대로 견주기 어렵습니다."}
        </p>
      </div>

      {failed && <Empty>저장된 대화를 불러오지 못했습니다.</Empty>}
      {!failed && data === null && <p role="status" className="text-ink-3">두 해를 계산하는 중</p>}
      {!failed && data !== null && (
        <div className="transition-opacity duration-200" style={{ opacity: current ? 1 : 0.5 }} aria-busy={!current}>
          <Comparison data={data} />
        </div>
      )}
    </Section>
  );
}

/** `12% 증가`; from nothing there is no percentage to give. */
function changeOf(before: number, after: number): string {
  if (!Number.isFinite(before) || !Number.isFinite(after)) return "";
  if (before === after) return "변화 없음";
  if (before === 0) return "새로 생김";
  if (after === 0) return "없어짐";
  const change = after / before - 1;
  if (change >= 1) return `${(after / before).toFixed(1)}배`;
  const points = Math.round(Math.abs(change) * 100);
  return points === 0 ? "변화 없음" : `${points}% ${change > 0 ? "증가" : "감소"}`;
}

/** Rates are compared by the points between them: 2% to 4% is not "twice as rude". */
function pointsOf(before: number, after: number): string {
  if (!Number.isFinite(before) || !Number.isFinite(after)) return "";
  const points = (after - before) * 100;
  return Math.abs(points) < 0.05 ? "변화 없음" : `${points > 0 ? "+" : "−"}${Math.abs(points).toFixed(1)}%p`;
}

function Comparison({ data }: { data: YearsReport }) {
  const { before, after } = data;
  const names: [string, string] = [`${data.years[0]}년`, `${data.years[1]}년`];
  const group = Math.max(before.overview.speakers, after.overview.speakers) >= 3;

  if (before.overview.messages === 0 || after.overview.messages === 0) {
    return <Empty>{names[before.overview.messages === 0 ? 0 : 1]}에는 이 대화방에 남은 메시지가 없습니다.</Empty>;
  }

  const letters = (r: Report) => r.words?.laughter.reduce((n, l) => n + l.letters, 0) ?? 0;
  const pictures = (r: Report) => r.media.items.photo + r.media.items.video;
  const plain = (unit: string) => (v: number) => `${count(Math.round(v))}${unit}`;
  const tiles = [
    { label: "메시지", get: (r: Report) => r.overview.messages, format: plain("개") },
    { label: "대화한 날", get: (r: Report) => r.overview.activeDays, format: plain("일") },
    { label: "대화한 날의 평균", get: (r: Report) => r.overview.perActiveDay, format: plain("개") },
    { label: "나눈 대화", get: (r: Report) => r.overview.sessions, format: plain("번") },
    { label: "글자 수", get: (r: Report) => r.overview.characters, format: plain("자") },
    { label: "ㅋ, ㅎ", get: letters, format: plain("자") },
    { label: "사진, 동영상", get: pictures, format: plain("개") },
    { label: "통화", get: (r: Report) => r.moments.calls.total, format: plain("번") },
  ].filter((t) => t.get(before) > 0 || t.get(after) > 0);

  const legend: LegendItem[] = [
    { label: names[0], color: BEFORE },
    { label: names[1], color: AFTER },
  ];
  const lines = (a: number[], b: number[]): TrendLinesProps["series"] => [
    { key: "before", label: names[0], color: BEFORE, values: a },
    { key: "after", label: names[1], color: AFTER, values: b },
  ];

  const people = after.order.filter((s) => before.traits[s].messages + after.traits[s].messages > 0).slice(0, PEOPLE_SHOWN);
  const shared = EXPRESSIONS.map((e, i) => ({
    key: e.id,
    label: e.label,
    before: rate(before.expressions.totals[i], before.expressions.texts),
    after: rate(after.expressions.totals[i], after.expressions.texts),
  })).filter((e) => e.before > 0 || e.after > 0);
  // A year of nothing but photos has no rates to compare.
  const spoke = [before, after].every((r) => r.expressions.texts.some((n) => n > 0));

  return (
    <Section>
      <TileRow>
        {tiles.map((t) => {
          const [a, b] = [t.get(before), t.get(after)];
          return <StatTile key={t.label} label={t.label} value={t.format(b)} note={`${names[0]} ${t.format(a)}, ${changeOf(a, b)}`} />;
        })}
      </TileRow>

      <Volume data={data} legend={legend} lines={lines} />

      <Pair>
        <Figure title="시간대" legend={legend}>
          <TrendLines
            height={240}
            periods={HOURS}
            ticksFor={() => [0, 6, 12, 18].map((h) => ({ at: h / 24, label: `${h}시` }))}
            series={lines(shares(before.time.byHour), shares(after.time.byHour))}
            format={(v) => pct(v, 1)}
            formatTick={(v) => pct(v)}
          />
        </Figure>
        <Figure title="요일별 하루 평균" legend={legend}>
          <TrendLines
            height={240}
            periods={WEEKDAYS}
            ticksFor={() => WEEKDAY_LABELS.map((label, i) => ({ at: i / 7, label }))}
            series={lines(perWeekday(before, data.windows.before), perWeekday(after, data.windows.after))}
            format={(v) => `${count(Math.round(v))}개`}
            formatTick={(v) => count(Math.round(v))}
          />
        </Figure>
      </Pair>

      <Figure
        title="사람별 메시지"
        views={[
          {
            id: "count",
            label: "개수",
            render: () => (
              <PairedBars
                names={names}
                data={people.map((s) => ({
                  key: String(s),
                  label: after.speakers[s],
                  color: seriesColor(after.slot[s]),
                  before: before.traits[s].messages,
                  after: after.traits[s].messages,
                }))}
                format={(v) => `${count(v)}개`}
                change={changeOf}
              />
            ),
          },
          {
            id: "share",
            label: "비율",
            render: () => (
              <PairedBars
                names={names}
                data={people.map((s) => ({
                  key: String(s),
                  label: after.speakers[s],
                  color: seriesColor(after.slot[s]),
                  before: before.traits[s].share,
                  after: after.traits[s].share,
                }))}
                format={(v) => pct(v, 1)}
                change={pointsOf}
              />
            ),
          },
          {
            id: "table",
            label: "표",
            render: () => (
              <DataTable head={["이름", names[0], names[1], "변화"]}>
                {people.map((s) => {
                  const [a, b] = [before.traits[s].messages, after.traits[s].messages];
                  return <DataRow key={s} cells={[after.speakers[s], `${count(a)}개`, `${count(b)}개`, changeOf(a, b)]} />;
                })}
              </DataTable>
            ),
          },
        ]}
      />

      <Habits data={data} people={people} />

      {(data.gained.length > 0 || data.lost.length > 0) && (
        <Pair>
          <Words title={`${names[1]}에 비중이 늘어난 단어`} words={data.gained} />
          <Words title={`${names[1]}에 비중이 줄어든 단어`} words={data.lost} />
        </Pair>
      )}

      {spoke && shared.length > 0 && (
        <Figure
          title="감정 표현"
          note="메시지 가운데 해당 표현이 들어간 비율입니다."
          views={[
            { id: "bars", label: "그래프", render: () => <PairedBars split names={names} data={shared} format={(v) => pct(v, 1)} change={pointsOf} /> },
            {
              id: "table",
              label: "표",
              render: () => (
                <DataTable head={["표현", names[0], names[1], "변화"]}>
                  {shared.map((e) => (
                    <DataRow key={e.key} cells={[e.label, pct(e.before, 1), pct(e.after, 1), pointsOf(e.before, e.after)]} />
                  ))}
                </DataTable>
              ),
            },
          ]}
        />
      )}

      <Figure title="해마다의 기록">
        <DataTable head={["", ...names]}>
          {recordRows(group).map(([label, get]) => {
            const cells = [get(before), get(after)];
            return cells.every((c) => c === null) ? null : <DataRow key={label} cells={[label, ...cells.map((c) => c ?? "없음")]} />;
          })}
        </DataTable>
      </Figure>

      <Titles before={before} after={after} names={names} />
    </Section>
  );
}

const HOURS = Array.from({ length: 24 }, (_, h) => ({ key: h, label: hourName(h) }));
const WEEKDAYS = WEEKDAY_LABELS.map((w, i) => ({ key: i, label: `${w}요일` }));
const MONTHS = Array.from({ length: 12 }, (_, m) => ({ key: m, label: `${m + 1}월` }));
/** Every date of a leap year, so both years share one axis. */
const DATES = Array.from({ length: 366 }, (_, i) => {
  const { month, date } = dayIndexToParts(dayIndex(new Date(2024, 0, 1 + i).getTime()));
  return { key: i, label: `${month}월 ${date}일`, month, date };
});

const rate = (n: number, texts: Uint32Array) => {
  const said = texts.reduce((a, b) => a + b, 0);
  return said === 0 ? 0 : n / said;
};

function shares(counts: Uint32Array): number[] {
  const total = counts.reduce((a, b) => a + b, 0);
  return Array.from(counts, (n) => (total === 0 ? 0 : n / total));
}

/** Over every date compared, the quiet ones before the year's first message included. */
function perWeekday({ time }: Report, window: Range): number[] {
  const days = new Array<number>(7).fill(0);
  for (let d = dayIndex(window.from); d <= dayIndex(window.to); d++) days[weekdayOf(d)]++;
  return Array.from(time.byWeekday, (n, w) => (days[w] === 0 ? Number.NaN : n / days[w]));
}

/** Volume over the year: how far ahead or behind, and which months made it so. */
function Volume({
  data,
  legend,
  lines,
}: {
  data: YearsReport;
  legend: LegendItem[];
  lines: (a: number[], b: number[]) => TrendLinesProps["series"];
}) {
  const { before, after, windows } = data;
  const S = after.speakers.length;
  const months = [monthTotals(before.time, windows.before, S), monthTotals(after.time, windows.after, S)];
  const running = [runningTotal(before.time, windows.before), runningTotal(after.time, windows.after)];

  // Only the part of the year either side reaches.
  const reach = (rows: number[][]) => {
    const seen = rows[0].map((v, i) => Number.isFinite(v) || Number.isFinite(rows[1][i]));
    return [seen.indexOf(true), seen.lastIndexOf(true) + 1] as const;
  };
  const [m0, m1] = reach(months);
  const [d0, d1] = reach(running);

  const monthly = (room: number): AxisTick[] => {
    const step = (m1 - m0) * 38 <= room ? 1 : 2;
    return MONTHS.slice(m0, m1).filter((_, i) => i % step === 0).map((m) => ({ at: (m.key - m0) / (m1 - m0), label: m.label }));
  };
  const daily = (room: number): AxisTick[] => {
    const dates = DATES.slice(d0, d1);
    const starts = dates.filter((d) => d.date === 1);
    // Under two months there are too few firsts to read the axis by.
    if (starts.length < 2) {
      const every = Math.max(1, Math.ceil(dates.length / Math.max(2, Math.floor(room / 76))));
      return dates.filter((_, i) => i % every === 0).map((d) => ({ at: (d.key - d0) / dates.length, label: d.label }));
    }
    const step = starts.length * 38 <= room ? 1 : 2;
    return starts.filter((_, i) => i % step === 0).map((d) => ({ at: (d.key - d0) / dates.length, label: `${d.month}월` }));
  };

  const views = [
    {
      id: "running",
      label: "누적",
      render: () => (
        <TrendLines
          periods={DATES.slice(d0, d1)}
          ticksFor={daily}
          series={lines(running[0].slice(d0, d1), running[1].slice(d0, d1))}
          format={(v) => `${count(v)}개`}
          formatTick={count}
        />
      ),
    },
    {
      id: "months",
      label: "달별",
      render: () => (
        <TrendLines
          periods={MONTHS.slice(m0, m1)}
          ticksFor={monthly}
          series={lines(months[0].slice(m0, m1), months[1].slice(m0, m1))}
          format={(v) => `${count(v)}개`}
          formatTick={count}
        />
      ),
    },
    {
      id: "table",
      label: "표",
      render: () => (
        <DataTable head={["달", ...legend.map((l) => l.label), "변화"]}>
          {MONTHS.slice(m0, m1).map((m) => {
            const [a, b] = months.map((row) => row[m.key]);
            const cell = (v: number) => (Number.isFinite(v) ? `${count(v)}개` : "—");
            return <DataRow key={m.key} cells={[m.label, cell(a), cell(b), changeOf(a, b)]} />;
          })}
        </DataTable>
      ),
    },
  ];
  return <Figure title="메시지" legend={legend} views={views} />;
}

const HABITS_SHOWN = 4;
/** Below this many messages a rate moves on its own. */
const HABIT_FLOOR = 100;
/** Counts have their own chart; these are how each person talks. */
const HABIT_MEASURES = MEASURES.filter((m) => m.key !== "messages" && m.key !== "days");

/** What changed most in the way each person talks. */
function Habits({ data, people }: { data: YearsReport; people: number[] }) {
  const { before, after } = data;
  const floor = Math.max(HABIT_FLOOR, titleFloor(before.overview.messages), titleFloor(after.overview.messages));
  const rows = people
    .filter((s) => before.traits[s].messages >= floor && after.traits[s].messages >= floor)
    .map((s) => ({
      s,
      changes: HABIT_MEASURES.map((m) => {
        const [a, b] = [m.get(before, before.traits[s]), m.get(after, after.traits[s])];
        // A habit that appeared or vanished is a change too, so zero gets a floor.
        const least = SHARES.has(m.key) ? 0.005 : Number.EPSILON;
        return { m, a, b, size: Math.abs(Math.log((b + least) / (a + least))) };
      })
        // Large enough to notice, and still different once rounded for print.
        .filter(({ m, a, b, size }) => Number.isFinite(size) && size >= 0.15 && m.format(a, before) !== m.format(b, after))
        .filter(({ m, a, b }) => !SHARES.has(m.key) || Math.max(a, b) >= 0.02)
        .sort((x, y) => y.size - x.size)
        .slice(0, HABITS_SHOWN),
    }))
    .filter((r) => r.changes.length > 0);
  if (rows.length === 0) return null;

  return (
    <Figure title="말투의 변화">
      <ul className="grid gap-4 lg:grid-cols-2">
        {rows.map(({ s, changes }) => (
          <li key={s} className="min-w-0 rounded-3xl bg-paper-deep p-5 sm:p-6">
            <div className="mb-4 flex items-center gap-3">
              <Avatar name={after.speakers[s]} color={seriesColor(after.slot[s])} />
              <p className="min-w-0 truncate text-lg font-extrabold">{after.speakers[s]}</p>
            </div>
            <dl className="space-y-2 text-[0.9375rem]">
              {changes.map(({ m, a, b }) => (
                <div key={m.key} className="flex items-baseline justify-between gap-4">
                  <dt className="min-w-0 truncate text-ink-2">{m.label}</dt>
                  <dd className="tnum shrink-0 whitespace-nowrap">
                    <span className="text-ink-3">{m.format(a, before)}</span>
                    <span aria-hidden="true" className="mx-2 text-ink-3">→</span>
                    <strong>{m.format(b, after)}</strong>
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </Figure>
  );
}

const SHARES = new Set(["short", "question", "exclaim", "laugh", "tears", "polite", "chosung", "emoticon", "photo", "link", "night", "morning", "daytime", "evening", "opener", "closer", "fast"]);

function Words({ title, words }: { title: string; words: YearWord[] }) {
  return (
    <Figure title={title}>
      {words.length === 0 ? (
        <p className="text-[0.9375rem] text-ink-2">눈에 띄게 달라진 단어가 없습니다.</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {words.map((w) => (
            <li key={w.word} className="bubble bg-paper-deep px-4 py-2">
              <strong className="mr-2.5">{w.word}</strong>
              <span className="tnum text-sm text-ink-3">
                {count(w.before)} → {count(w.after)}번
              </span>
            </li>
          ))}
        </ul>
      )}
    </Figure>
  );
}

/** Null where a year has nothing to say, which the table prints as 없음. */
const recordRows = (group: boolean): Array<[string, (r: Report) => string | null]> => [
  ["가장 많이 말한 날", ({ time }) => (time.peakDay === null ? null : `${shortDate(time.peakDay.day)}, ${count(time.peakDay.count)}개`)],
  ["연속으로 대화한 날", ({ time }) => (time.longestStreak === null ? null : `${count(time.longestStreak.days)}일`)],
  ["가장 긴 침묵", ({ time }) => (time.longestSilence === null ? null : `${count(time.longestSilence.days)}일`)],
  ["가장 많이 말한 시간", ({ time }) => hourName(time.busiestHour)],
  ["답장 중앙값", ({ replies }) => (Number.isFinite(replies.overallMedian) ? formatReplyTime(replies.overallMedian, replies.resolutionMs) : null)],
  [
    "가장 자주 답한 사이",
    (r) => {
      const best = [...r.network.pairs].sort((x, y) => y.mutual - x.mutual)[0];
      return !group || best === undefined || best.mutual === 0 ? null : `${r.speakers[best.a]}, ${r.speakers[best.b]}`;
    },
  ],
  ["자주 쓴 단어", (r) => r.words?.top.slice(0, 3).map((w) => w.word).join(", ") || null],
  ["유행어", ({ buzz }) => [...(buzz?.current ?? []), ...(buzz?.past ?? [])].sort((x, y) => y.score - x.score).slice(0, 3).map((w) => w.word).join(", ") || null],
  ["화제", ({ buzz }) => buzz?.topics.slice(0, 3).map((w) => w.word).join(", ") || null],
];

const shortDate = (day: number) => {
  const { month, date } = dayIndexToParts(day);
  return `${month}월 ${date}일`;
};

/** Titles that changed hands first, then the ones that were kept. */
function Titles({ before, after, names }: { before: Report; after: Report; names: [string, string] }) {
  const ids = new Map([...before.titles, ...after.titles].map((t) => [t.id, t.label]));
  const rows = [...ids]
    .map(([id, label]) => {
      const [a, b] = [before, after].map((r) => r.titles.find((t) => t.id === id)?.speaker);
      return { id, label, a, b };
    })
    .sort((x, y) => Number(x.a === x.b) - Number(y.a === y.b));
  if (rows.length === 0) return null;
  const who = (s: number | undefined) =>
    s === undefined ? (
      "없음"
    ) : (
      <span className="inline-flex max-w-[9rem] items-center gap-1.5">
        <span aria-hidden="true" className="size-2.5 shrink-0 rounded-[3px]" style={{ background: seriesColor(after.slot[s]) }} />
        <span className="truncate">{after.speakers[s]}</span>
      </span>
    );
  return (
    <Figure title="칭호의 주인">
      <DataTable head={["칭호", ...names]}>
        {rows.map((r) => (
          <DataRow key={r.id} cells={[<span key="label" className={r.a === r.b ? "" : "font-bold"}>{r.label}</span>, who(r.a), who(r.b)]} />
        ))}
      </DataTable>
    </Figure>
  );
}
