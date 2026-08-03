import type { Report, SpeakerTraits } from "../analysis";
import { formatReplyTime } from "../analysis";
import { DataRow, DataTable, Figure } from "../charts/Figure";
import { Section } from "./Section";
import { count, pct, useSpeakers, type SpeakerView } from "./useSpeakers";

/** The traits shown on a profile card, as shares of the group's own maximum. */
const BARS: Array<{ label: string; get: (t: SpeakerTraits) => number; format: (v: number) => string }> =
  [
    { label: "질문", get: (t) => t.questionRate, format: (v) => pct(v) },
    { label: "단답", get: (t) => t.shortRate, format: (v) => pct(v) },
    { label: "장문", get: (t) => t.meanLength, format: (v) => `${v.toFixed(0)}자` },
    { label: "연속 발화", get: (t) => t.burstIndex, format: (v) => `${v.toFixed(1)}개` },
    { label: "ㅋㅎ", get: (t) => t.laughRate, format: (v) => pct(v) },
    { label: "존댓말", get: (t) => t.politeRate, format: (v) => pct(v) },
    { label: "새벽", get: (t) => t.nightRate, format: (v) => pct(v) },
    { label: "대화 시작", get: (t) => t.openerRate, format: (v) => pct(v) },
  ];

export function People({ report }: { report: Report }) {
  const speakers = useSpeakers(report);

  // Normalised against the group's own maximum, so a bar reads as "compared to
  // the others here" rather than against an arbitrary absolute scale.
  const ceilings = BARS.map((bar) =>
    Math.max(...speakers.map((s) => bar.get(report.traits[s.index])), Number.EPSILON),
  );

  const titlesFor = (index: number) => report.titles.filter((t) => t.speaker === index);

  return (
    <Section
      id="people"
      numeral="02"
      title="사람들"
      lede="누가 얼마나 말했는지는 앞에서 봤습니다. 여기서는 어떻게 말하는지를 봅니다 — 전부 비율이라, 조용한 사람도 질문왕이 될 수 있습니다."
    >
      <div className="grid gap-px overflow-hidden rounded-sm bg-rule sm:grid-cols-2">
        {speakers.map((speaker) => (
          <ProfileCard
            key={speaker.index}
            speaker={speaker}
            traits={report.traits[speaker.index]}
            ceilings={ceilings}
            titles={titlesFor(speaker.index)}
            resolutionMs={report.replies.resolutionMs}
          />
        ))}
      </div>

      <Figure
        title="칭호"
        note="지표별로 가장 높은(또는 가장 빠른) 사람에게 하나씩 갑니다. 전체 메시지의 1% 미만인 사람은 후보에서 빠집니다 — 세 마디 하고 질문왕이 되는 일을 막기 위해서입니다."
        views={[
          { id: "chart", label: "카드", render: () => (
        <ul className="grid gap-px overflow-hidden rounded-sm bg-rule sm:grid-cols-2 lg:grid-cols-3">
          {report.titles.map((t) => {
            const speaker = speakers.find((s) => s.index === t.speaker);
            return (
              <li key={t.id} className="flex items-center gap-4 bg-paper p-4">
                <span
                  aria-hidden="true"
                  className="mt-0.5 h-9 w-1 shrink-0 rounded-full"
                  style={{ background: speaker?.color ?? "var(--c-s-other)" }}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[0.92rem] font-bold">{t.label}</p>
                  <p className="mt-0.5 truncate text-[0.75rem] text-ink-2">
                    {report.speakers[t.speaker]}
                  </p>
                  <p className="mt-1 text-[0.68rem] text-ink-3">{t.caption}</p>
                </div>
                <span className="shrink-0 text-[0.82rem] font-semibold tabular-nums">
                  {t.value}
                </span>
              </li>
            );
          })}
          {/* The hairline grid is drawn by a 1px gap over a ruled background,
              so a partly-filled last row would show as a solid block. */}
          {Array.from({ length: (3 - (report.titles.length % 3)) % 3 }, (_, i) => (
            <li key={`filler${i}`} aria-hidden="true" className="hidden bg-paper lg:block" />
          ))}
        </ul>
          ) },
          { id: "table", label: "표", render: () => (
            <DataTable head={["칭호", "받은 사람", "기준", "값"]}>
              {report.titles.map((t) => (
                <DataRow
                  key={t.id}
                  cells={[t.label, report.speakers[t.speaker], t.caption, t.value]}
                />
              ))}
            </DataTable>
          ) },
        ]}
      />
    </Section>
  );
}

function ProfileCard({
  speaker,
  traits,
  ceilings,
  titles,
  resolutionMs,
}: {
  speaker: SpeakerView;
  traits: SpeakerTraits;
  ceilings: number[];
  titles: Report["titles"];
  resolutionMs: number;
}) {
  return (
    <article className="bg-paper p-6">
      <header className="flex items-baseline justify-between gap-4">
        <h3 className="flex min-w-0 items-baseline gap-2.5">
          <span
            aria-hidden="true"
            className="size-2.5 shrink-0 rounded-[2px]"
            style={{ background: speaker.color }}
          />
          <span className="truncate text-[1.15rem] font-bold">{speaker.name}</span>
        </h3>
        <p className="shrink-0 text-[0.75rem] text-ink-3">
          <span className="tnum">{count(traits.messages)}</span>건 · {pct(traits.share, 1)}
        </p>
      </header>

      {titles.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {titles.map((t) => (
            <li
              key={t.id}
              className="rounded-full border border-rule-strong px-2.5 py-0.5 text-[0.7rem] font-medium"
            >
              {t.label}
            </li>
          ))}
        </ul>
      )}

      <dl className="mt-5 space-y-2">
        {BARS.map((bar, i) => {
          const value = bar.get(traits);
          return (
            <div key={bar.label} className="grid grid-cols-[3.6rem_1fr_3.2rem] items-center gap-3">
              <dt className="text-[0.72rem] text-ink-2">{bar.label}</dt>
              <dd className="h-1.5">
                <div
                  className="h-full rounded-r-[3px]"
                  style={{
                    width: `${Math.max(1.5, (value / ceilings[i]) * 100)}%`,
                    background: speaker.color,
                  }}
                />
              </dd>
              <dd className="text-right text-[0.7rem] tabular-nums text-ink-3">
                {bar.format(value)}
              </dd>
            </div>
          );
        })}
      </dl>

      <p className="mt-4 border-t border-rule pt-3 text-[0.72rem] text-ink-3">
        답장 중앙값 {formatReplyTime(traits.replyMedian, resolutionMs)} · 1분 내{" "}
        {pct(traits.replyWithin1min)} · 마지막 말 {pct(traits.closerRate)}
      </p>
    </article>
  );
}
