import { useState } from "react";
import { crazesOf, type Report, type WordShift } from "../analysis";
import { ADVERBS, DEFAULT_CLASSES, NOUNS, PREDICATES } from "../analysis/wordClass";
import { ColumnChart } from "../charts/ColumnChart";
import { Figure } from "../charts/Figure";
import { RankedBars, WordRanking } from "../charts/RankedBars";
import { Checkbox } from "../components/Checkbox";
import { formatCount } from "../format";
import { Expressions } from "./Expressions";
import { Empty, Pair, Section, SpeakerHeading } from "./Section";
import { useSpeakers } from "./useSpeakers";
import { WordSearch } from "./WordSearch";

const CLASSES = [
  { bit: NOUNS, label: "명사" },
  { bit: ADVERBS, label: "부사" },
  { bit: PREDICATES, label: "동사, 형용사" },
];

export function Words({ report }: { report: Report }) {
  const speakers = useSpeakers(report);
  const { words, buzz } = report;
  const [query, setQuery] = useState("");
  const [classes, setClasses] = useState(DEFAULT_CLASSES);
  if (words === null) return <Empty>단어를 분석하지 못했습니다.</Empty>;

  const laughterColumns = Array.from({ length: 10 }, (_, i) => ({
    key: String(i + 1),
    label: i === 9 ? "10+" : String(i + 1),
    value: speakers.reduce((sum, s) => sum + words.laughter[s.index].histogram[i], 0),
  }));

  // Crazes have a page of their own, and so do the pieces of a longer one.
  const crazes = buzz === null ? [] : crazesOf(buzz);
  const shifts = (
    [
      { title: "늘어난 말", list: words.rising, when: (m: string) => `${m}~` },
      { title: "줄어든 말", list: words.falling, when: (m: string) => `~${m}` },
    ] as Array<{ title: string; list: WordShift[]; when: (month: string) => string }>
  )
    .map((s) => ({
      ...s,
      list: s.list.filter((w) => !crazes.some((c) => c.word.includes(w.word) || c.stem === w.word)),
    }))
    .filter((s) => s.list.length > 0);
  const ranking = words.rankings[classes - 1];
  const look = (word: string) => {
    setQuery(word);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <Section>
      <WordSearch report={report} query={query} onQuery={setQuery} />

      <div className="space-y-4">
        <div role="group" aria-label="순위에 셀 품사" className="flex flex-wrap gap-x-6">
          {CLASSES.map((c) => (
            <label key={c.bit} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold">
              <Checkbox
                checked={(classes & c.bit) !== 0}
                // One has to stay, or there is nothing to rank.
                onChange={() => setClasses((now) => now ^ c.bit || now)}
              />
              {c.label}
            </label>
          ))}
        </div>

        <Pair>
          <Figure title="자주 쓴 단어">
            <RankedBars
              data={ranking.top.slice(0, 20).map((w) => ({ key: w.word, label: w.word, value: w.count }))}
              format={(v) => `${formatCount(v)}번`}
            />
          </Figure>

          <Figure title="사람별 특징 단어">
            <div className="space-y-7">
              {speakers.map((s) => {
                const list = ranking.distinctive[s.index].slice(0, 10);
                if (list.length === 0) return null;
                const top = list[0].score;
                return (
                  <div key={s.index}>
                    <SpeakerHeading name={s.name} color={s.color} className="mb-2.5" />
                    <WordRanking
                      words={list.map((w) => ({
                        word: w.word,
                        count: w.count,
                        weight: top === 0 ? 0.5 : w.score / top,
                      }))}
                      format={formatCount}
                    />
                  </div>
                );
              })}
            </div>
          </Figure>
        </Pair>
      </div>

      {report.moments.habits.some((h) => h.length > 0) && (
        <Figure title="입버릇" note="다섯 번 이상 통째로 되풀이한 말 가운데 그 사람이 남들보다 자주 쓴 것입니다.">
          <div className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
            {speakers.map((s) => {
              const habits = report.moments.habits[s.index];
              if (habits.length === 0) return null;
              return (
                <div key={s.index} className="min-w-0">
                  <SpeakerHeading name={s.name} color={s.color} className="mb-2.5" />
                  <ul className="flex flex-wrap gap-2">
                    {habits.map((h) => (
                      <li
                        key={h.text}
                        className="bubble flex max-w-full items-baseline gap-2 bg-paper-deep px-3.5 py-2"
                      >
                        <span className="truncate font-semibold">{h.text}</span>
                        <span className="tnum shrink-0 text-[0.8125rem] text-ink-3">{formatCount(h.count)}번</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </Figure>
      )}

      {report.clusters.length > 0 && (
        <Figure title="함께 나온 단어">
          <ul className="grid gap-3 sm:grid-cols-2">
            {report.clusters.map((c) => (
              <li
                key={c.words.join()}
                className="flex min-w-0 flex-wrap content-start gap-2 rounded-2xl bg-paper-deep p-4"
              >
                {c.words.map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => look(w)}
                    className="bubble min-h-11 max-w-full truncate bg-paper px-3.5 font-semibold transition-colors hover:bg-paper-inset"
                  >
                    {w}
                  </button>
                ))}
              </li>
            ))}
          </ul>
        </Figure>
      )}

      <Expressions report={report} />

      {shifts.length > 0 && (
        <Pair>
          {shifts.map((s) => (
            <Figure key={s.title} title={s.title} note="대화 기간의 앞 절반과 뒤 절반을 비교했습니다.">
              <ul className="flex flex-wrap gap-2.5">
                {s.list.map((w) => (
                  <li key={w.word}>
                    <button
                      type="button"
                      onClick={() => look(w.word)}
                      className="bubble flex min-h-11 items-baseline gap-2 bg-paper-deep px-4 py-2.5 transition-colors hover:bg-paper-inset"
                    >
                      <span className="font-semibold">{w.word}</span>
                      {w.month !== null && (
                        <span className="tnum text-[0.8125rem] text-ink-3">
                          {s.when(`${Math.floor(w.month / 12)}.${String((w.month % 12) + 1).padStart(2, "0")}`)}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </Figure>
          ))}
        </Pair>
      )}

      <Pair>
        {words.emojiTop.length > 0 && (
          <Figure title="이모지">
            <RankedBars
              data={words.emojiTop.slice(0, 8).map((e) => ({ key: e.word, label: e.word, value: e.count }))}
              format={(v) => `${formatCount(v)}번`}
            />
          </Figure>
        )}
        {laughterColumns.some((c) => c.value > 0) && (
          <Figure title="ㅋ, ㅎ 길이">
            <ColumnChart
              data={laughterColumns}
              format={(v) => `${formatCount(v)}번`}
              height={170}
              labelFor={(key) => `${key}자`}
            />
            <ul className="mt-5 space-y-2">
              {speakers.map((s) => (
                <li key={s.index} className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate">{s.name}</span>
                  <span className="tnum text-ink-3">
                    모두 {formatCount(words.laughter[s.index].letters)}자, 평균{" "}
                    {words.laughter[s.index].meanLength.toFixed(1)}자, 최장{" "}
                    {formatCount(words.laughter[s.index].longest)}자
                  </span>
                </li>
              ))}
            </ul>
          </Figure>
        )}
      </Pair>

      {words.domains.length > 0 && (
        <Figure title="공유한 사이트">
          <RankedBars
            data={words.domains.slice(0, 8).map((d) => ({ key: d.word, label: d.word, value: d.count }))}
            format={(v) => `${formatCount(v)}번`}
          />
        </Figure>
      )}
    </Section>
  );
}
