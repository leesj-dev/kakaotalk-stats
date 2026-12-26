import {
  crazesOf,
  dayIndex,
  EXPRESSIONS,
  sum,
  WEEKDAY_LABELS,
  weekdayOf,
  type Range,
  type Report,
  type SpeakerTraits,
  type YearsReport,
  type YearWord,
} from "../../analysis";
import { DataRow, DataTable } from "../../charts/DataTable";
import { Figure } from "../../charts/Figure";
import type { LegendItem } from "../../charts/Legend";
import { PairedBars } from "../../charts/PairedBars";
import { seriesColor } from "../../charts/palette";
import { HOUR_PERIODS } from "../../charts/scale";
import { TrendLines, type TrendLinesProps } from "../../charts/TrendLines";
import { formatCount, formatHour, formatMonthDay, formatPercent, formatReplyTime } from "../../format";
import { Empty, Pair, Section } from "../Section";
import { StatTile, TileRow } from "../StatTile";
import { laughterLetters, pictureCount } from "../totals";
import { changeOf, pointsOf } from "./change";
import { Habits } from "./Habits";
import { TitleHolders } from "./TitleHolders";
import { Volume } from "./Volume";

/** Colour means a person everywhere else, so the two years are told apart by weight. */
const BEFORE = "var(--c-mark-strong)";
const AFTER = "var(--c-ink)";

const PEOPLE_SHOWN = 8;

const WEEKDAYS = WEEKDAY_LABELS.map((w, i) => ({ key: i, label: `${w}요일` }));

/** Everything about the two years, once both have been worked out. */
export function Comparison({ data }: { data: YearsReport }) {
  const { before, after } = data;
  const names: [string, string] = [`${data.years[0]}년`, `${data.years[1]}년`];
  const group = Math.max(before.overview.speakers, after.overview.speakers) >= 3;

  if (before.overview.messages === 0 || after.overview.messages === 0) {
    return <Empty>{names[before.overview.messages === 0 ? 0 : 1]}에는 이 대화방에 남은 메시지가 없습니다.</Empty>;
  }

  const plain = (unit: string) => (v: number) => `${formatCount(Math.round(v))}${unit}`;
  const tiles = [
    { label: "메시지", get: (r: Report) => r.overview.messages, format: plain("개") },
    { label: "대화한 날", get: (r: Report) => r.overview.activeDays, format: plain("일") },
    { label: "대화한 날의 평균", get: (r: Report) => r.overview.perActiveDay, format: plain("개") },
    { label: "나눈 대화", get: (r: Report) => r.overview.sessions, format: plain("번") },
    { label: "글자 수", get: (r: Report) => r.overview.characters, format: plain("자") },
    { label: "ㅋ, ㅎ", get: laughterLetters, format: plain("자") },
    { label: "사진, 동영상", get: pictureCount, format: plain("개") },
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

  const people = after.order
    .filter((s) => before.traits[s].messages + after.traits[s].messages > 0)
    .slice(0, PEOPLE_SHOWN);
  const perPerson = (get: (t: SpeakerTraits) => number) =>
    people.map((s) => ({
      key: String(s),
      label: after.speakers[s],
      color: seriesColor(after.slot[s]),
      before: get(before.traits[s]),
      after: get(after.traits[s]),
    }));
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
          return (
            <StatTile
              key={t.label}
              label={t.label}
              value={t.format(b)}
              note={`${names[0]} ${t.format(a)}, ${changeOf(a, b)}`}
            />
          );
        })}
      </TileRow>

      <Volume data={data} legend={legend} lines={lines} />

      <Pair>
        <Figure title="시간대" legend={legend}>
          <TrendLines
            height={240}
            periods={HOUR_PERIODS}
            ticksFor={() => [0, 6, 12, 18].map((h) => ({ at: h / 24, label: `${h}시` }))}
            series={lines(shares(before.time.byHour), shares(after.time.byHour))}
            format={(v) => formatPercent(v, 1)}
            formatTick={(v) => formatPercent(v)}
          />
        </Figure>
        <Figure title="요일별 하루 평균" legend={legend}>
          <TrendLines
            height={240}
            periods={WEEKDAYS}
            ticksFor={() => WEEKDAY_LABELS.map((label, i) => ({ at: i / 7, label }))}
            series={lines(perWeekday(before, data.windows.before), perWeekday(after, data.windows.after))}
            format={(v) => `${formatCount(Math.round(v))}개`}
            formatTick={(v) => formatCount(Math.round(v))}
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
                data={perPerson((t) => t.messages)}
                format={(v) => `${formatCount(v)}개`}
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
                data={perPerson((t) => t.share)}
                format={(v) => formatPercent(v, 1)}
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
                  return (
                    <DataRow
                      key={s}
                      cells={[after.speakers[s], `${formatCount(a)}개`, `${formatCount(b)}개`, changeOf(a, b)]}
                    />
                  );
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
            {
              id: "bars",
              label: "그래프",
              render: () => (
                <PairedBars split names={names} data={shared} format={(v) => formatPercent(v, 1)} change={pointsOf} />
              ),
            },
            {
              id: "table",
              label: "표",
              render: () => (
                <DataTable head={["표현", names[0], names[1], "변화"]}>
                  {shared.map((e) => (
                    <DataRow
                      key={e.key}
                      cells={[
                        e.label,
                        formatPercent(e.before, 1),
                        formatPercent(e.after, 1),
                        pointsOf(e.before, e.after),
                      ]}
                    />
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
            return cells.every((c) => c === null) ? null : (
              <DataRow key={label} cells={[label, ...cells.map((c) => c ?? "없음")]} />
            );
          })}
        </DataTable>
      </Figure>

      <TitleHolders before={before} after={after} names={names} />
    </Section>
  );
}

const rate = (n: number, texts: Uint32Array) => {
  const said = sum(texts);
  return said === 0 ? 0 : n / said;
};

function shares(counts: Uint32Array): number[] {
  const total = sum(counts);
  return Array.from(counts, (n) => (total === 0 ? 0 : n / total));
}

/** Over every date compared, the quiet ones before the year's first message included. */
function perWeekday({ time }: Report, window: Range): number[] {
  const days = new Array<number>(7).fill(0);
  for (let d = dayIndex(window.from); d <= dayIndex(window.to); d++) days[weekdayOf(d)]++;
  return Array.from(time.byWeekday, (n, w) => (days[w] === 0 ? Number.NaN : n / days[w]));
}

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
                {formatCount(w.before)} → {formatCount(w.after)}번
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
  [
    "가장 많이 말한 날",
    ({ time }) =>
      time.peakDay === null ? null : `${formatMonthDay(time.peakDay.day)}, ${formatCount(time.peakDay.count)}개`,
  ],
  [
    "연속으로 대화한 날",
    ({ time }) => (time.longestStreak === null ? null : `${formatCount(time.longestStreak.days)}일`),
  ],
  ["가장 긴 침묵", ({ time }) => (time.longestSilence === null ? null : `${formatCount(time.longestSilence.days)}일`)],
  ["가장 많이 말한 시간", ({ time }) => formatHour(time.busiestHour)],
  [
    "답장 중앙값",
    ({ replies }) =>
      Number.isFinite(replies.overallMedian) ? formatReplyTime(replies.overallMedian, replies.resolutionMs) : null,
  ],
  [
    "가장 자주 답한 사이",
    (r) => {
      const best = [...r.network.pairs].sort((x, y) => y.mutual - x.mutual)[0];
      return !group || best === undefined || best.mutual === 0 ? null : `${r.speakers[best.a]}, ${r.speakers[best.b]}`;
    },
  ],
  [
    "자주 쓴 단어",
    (r) =>
      r.words?.top
        .slice(0, 3)
        .map((w) => w.word)
        .join(", ") || null,
  ],
  [
    "유행어",
    ({ buzz }) =>
      (buzz === null ? [] : crazesOf(buzz))
        .sort((x, y) => y.score - x.score)
        .slice(0, 3)
        .map((w) => w.word)
        .join(", ") || null,
  ],
  [
    "화제",
    ({ buzz }) =>
      buzz?.topics
        .slice(0, 3)
        .map((w) => w.word)
        .join(", ") || null,
  ],
];
