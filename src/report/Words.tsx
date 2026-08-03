import { useMemo, useState } from "react";
import type { Report, WordTrend } from "../analysis";
import { formatMonth } from "../analysis";
import { ColumnChart } from "../charts/ColumnChart";
import { DataRow, DataTable, Figure } from "../charts/Figure";
import { RankedBars, WordRanking } from "../charts/RankedBars";
import { TrendLines } from "../charts/TrendLines";
import { Section } from "./Section";
import { count, useSpeakers } from "./useSpeakers";

export function Words({ report }: { report: Report }) {
  const speakers = useSpeakers(report);
  const words = report.words;
  const [trendWord, setTrendWord] = useState<string | null>(null);

  const periods = useMemo(() => (words?.months ?? []).map((m) => ({ key: m, label: formatMonth(m) })), [words]);

  const selected = useMemo(() => {
    if (words === null) return null;
    const target = trendWord ?? words.emerging[0]?.word ?? words.fading[0]?.word ?? words.top[0]?.word ?? null;
    return words.trends.find((t) => t.word === target) ?? null;
  }, [words, trendWord]);

  if (words === null) return null;

  const laughterColumns = Array.from({ length: 10 }, (_, i) => {
    const total = speakers.reduce((sum, s) => sum + words.laughter[s.index].histogram[i], 0);
    return { key: String(i + 1), label: i === 9 ? "10+" : String(i + 1), value: total };
  }).filter((c, i) => i < 9 || c.value > 0);

  return (
    <Section
      id="words"
      numeral="03"
      title="말"
      lede="형태소 분석기로 조사와 어미를 떼고 명사만 셌습니다. 학교·학교에·학교에서·학교가·학교는은 모두 한 단어입니다."
    >
      <div className="grid gap-12 lg:grid-cols-[1fr_1.25fr] lg:gap-14">
        <Figure title="가장 자주 나온 말">
          <RankedBars
            data={words.top.slice(0, 20).map((w) => ({
              key: w.word,
              label: w.word,
              value: w.count,
            }))}
            format={(v) => `${count(v)}회`}
            labelWidth="minmax(3.5rem, 6rem)"
          />
        </Figure>

        <Figure title="특정 사람만 자주 쓰는 말">
          <div className="space-y-7">
            {speakers.map((s) => {
              const list = words.distinctive[s.index].slice(0, 10);
              if (list.length === 0) return null;
              const top = list[0].score;
              return (
                <div key={s.index}>
                  <p className="mb-2.5 flex items-center gap-2 text-[0.78rem] font-semibold">
                    <span
                      aria-hidden="true"
                      className="size-2.5 rounded-[2px]"
                      style={{ background: s.color }}
                    />
                    {s.name}
                  </p>
                  <WordRanking
                    color={s.color}
                    words={list.map((w) => ({
                      word: w.word,
                      count: w.count,
                      weight: top === 0 ? 0.5 : w.score / top,
                    }))}
                    format={(c) => `${count(c)}`}
                  />
                </div>
              );
            })}
          </div>
        </Figure>
      </div>

      {periods.length >= 4 && selected !== null && (
        <Figure
          title="유행어"
          note={`달마다 그 단어가 전체 단어에서 차지한 몫(만분율)입니다. ‘${selected.word}’는 ${formatMonth(selected.since)}부터 ${formatMonth(selected.until)}까지 자리를 잡았습니다.`}
          actions={
            <select
              value={selected.word}
              onChange={(e) => setTrendWord(e.target.value)}
              aria-label="추이를 볼 단어"
              className="rounded-sm border border-rule bg-paper px-2.5 py-1 text-[0.75rem] text-ink"
            >
              {words.emerging.length > 0 && (
                <optgroup label="새로 퍼진 말">
                  {words.emerging.map((t) => (
                    <option
                      key={t.word}
                      value={t.word}
                    >
                      {t.word}
                    </option>
                  ))}
                </optgroup>
              )}
              {words.fading.length > 0 && (
                <optgroup label="사라진 말">
                  {words.fading.map((t) => (
                    <option
                      key={t.word}
                      value={t.word}
                    >
                      {t.word}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="자주 쓰는 말">
                {words.trends.slice(0, 60).map((t) => (
                  <option
                    key={t.word}
                    value={t.word}
                  >
                    {t.word}
                  </option>
                ))}
              </optgroup>
            </select>
          }
          views={[
            {
              id: "chart",
              label: "그래프",
              render: () => (
                <>
                  <TrendLines
                    periods={periods}
                    series={[
                      {
                        key: selected.word,
                        label: selected.word,
                        color: "var(--c-s1)",
                        values: selected.share,
                      },
                    ]}
                    format={(v) => v.toFixed(0)}
                  />
                  <div className="mt-7 grid gap-7 sm:grid-cols-2">
                    <TrendChips
                      heading="뒤로 갈수록 많이 쓰인 말"
                      words={words.emerging}
                      selected={selected.word}
                      onSelect={setTrendWord}
                      stamp={(t) => `${formatMonth(t.since)}~`}
                    />
                    <TrendChips
                      heading="쓰다가 그만둔 말"
                      words={words.fading}
                      selected={selected.word}
                      onSelect={setTrendWord}
                      stamp={(t) => `~${formatMonth(t.until)}`}
                    />
                  </div>
                </>
              ),
            },
            {
              id: "table",
              label: "표",
              render: () => (
                <DataTable head={["달", "만분율"]}>
                  {periods.map((p, i) => (
                    <DataRow
                      key={p.key}
                      cells={[p.label, selected.share[i].toFixed(1)]}
                    />
                  ))}
                </DataTable>
              ),
            },
          ]}
        />
      )}

      <div className="grid gap-12 lg:grid-cols-3 lg:gap-14">
        {words.emojiTop.length > 0 && (
          <Figure title="가장 많이 쓴 이모지">
            <ul className="space-y-2.5">
              {words.emojiTop.slice(0, 8).map((e) => (
                <li
                  key={e.word}
                  className="flex items-center gap-3"
                >
                  <span className="text-[1.5rem] leading-none">{e.word}</span>
                  <span className="h-2 flex-1">
                    <span
                      className="block h-full rounded-r-[3px] bg-s1"
                      style={{ width: `${(e.count / words.emojiTop[0].count) * 100}%` }}
                    />
                  </span>
                  <span className="w-12 text-right text-[0.75rem] tabular-nums text-ink-3">{count(e.count)}</span>
                </li>
              ))}
            </ul>
          </Figure>
        )}

        <Figure
          title="웃음의 길이"
          note="ㅋ·ㅎ·ㅠ·ㅜ가 연달아 나온 길이의 분포입니다."
        >
          <ColumnChart
            data={laughterColumns}
            format={(v) => `${count(v)}번`}
            height={160}
            color="var(--c-s4)"
          />
          <ul className="mt-4 space-y-1.5">
            {speakers.map((s) => (
              <li
                key={s.index}
                className="flex items-baseline justify-between gap-3 text-[0.75rem]"
              >
                <span className="truncate text-ink-2">{s.name}</span>
                <span className="tabular-nums text-ink-3">평균 {words.laughter[s.index].meanLength.toFixed(1)}자</span>
              </li>
            ))}
          </ul>
        </Figure>

        {words.domains.length > 0 && (
          <Figure title="공유한 링크">
            <RankedBars
              data={words.domains.slice(0, 8).map((d) => ({
                key: d.word,
                label: d.word,
                value: d.count,
              }))}
              format={(v) => `${count(v)}회`}
              labelWidth="minmax(5rem, 8rem)"
            />
          </Figure>
        )}
      </div>
    </Section>
  );
}

function TrendChips({
  heading,
  words,
  selected,
  onSelect,
  stamp,
}: {
  heading: string;
  words: WordTrend[];
  selected: string;
  onSelect: (word: string) => void;
  stamp: (t: WordTrend) => string;
}) {
  if (words.length === 0) return null;
  return (
    <div>
      <p className="mb-3 text-[0.78rem] font-semibold text-ink-2">{heading}</p>
      <ul className="flex flex-wrap gap-2">
        {words.map((t) => (
          <li key={t.word}>
            <button
              type="button"
              onClick={() => onSelect(t.word)}
              className={[
                "rounded-full border px-3 py-1 text-[0.76rem] transition-colors",
                selected === t.word ? "border-ink bg-ink text-paper" : "border-rule-strong text-ink-2 hover:border-ink hover:text-ink",
              ].join(" ")}
            >
              {t.word}
              <span className="ml-1.5 text-[0.66rem] opacity-70">{stamp(t)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
