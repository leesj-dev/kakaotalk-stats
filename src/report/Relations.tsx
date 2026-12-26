import { useMemo } from "react";
import { answersOf, pairFloor, ratioOf, sum, type Report } from "../analysis";
import { Chord } from "../charts/Chord";
import { DataRow, DataTable } from "../charts/DataTable";
import { Figure } from "../charts/Figure";
import { MatrixHeatmap } from "../charts/MatrixHeatmap";
import { RankedBars } from "../charts/RankedBars";
import { formatCount, formatPercent, formatReplyTime } from "../format";
import { Influence } from "./Influence";
import { Empty, Pair, Section } from "./Section";
import { barsOf, othersOf, useSpeakers } from "./useSpeakers";

export function Relations({ report }: { report: Report }) {
  const speakers = useSpeakers(report);
  const { network, sessions } = report;

  // Compact the matrices down to the people actually on screen.
  const { counts, ratios, names, colors } = useMemo(() => {
    const n = speakers.length;
    const counts = new Uint32Array(n * n);
    const ratios = new Float64Array(n * n);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        counts[i * n + j] = answersOf(network, speakers[i].index, speakers[j].index);
        ratios[i * n + j] = ratioOf(network, speakers[i].index, speakers[j].index);
      }
    }
    return {
      counts,
      ratios,
      names: speakers.map((s) => s.name),
      colors: speakers.map((s) => s.color),
    };
  }, [speakers, network]);

  const pairs = network.pairs.filter((p) => p.mutual >= pairFloor(network) && speakers.some((s) => s.index === p.a) && speakers.some((s) => s.index === p.b)).slice(0, 8);

  if (speakers.length < 2 || network.total === 0) return <Empty>주고받은 답장이 없습니다.</Empty>;

  const { moments: m } = report;
  const others = othersOf(report, speakers);
  const bars = (values: ArrayLike<number>, share = false) => {
    const total = sum(Array.from(values));
    const rest = others?.members.reduce((n, s) => n + values[s], 0) ?? 0;
    return (
      <RankedBars
        data={[
          ...barsOf(speakers, values),
          ...(others === null ? [] : [{ key: "others", label: others.label, value: rest, color: others.color }]),
        ].map((bar) => ({ ...bar, sub: share && total > 0 ? formatPercent(bar.value / total) : undefined }))}
        format={(v) => `${formatCount(v)}번`}
      />
    );
  };
  const lulls = [
    { title: "침묵을 깬 사람", note: "하루 넘게 조용하던 방에서 먼저 말한 횟수입니다.", values: m.icebreaks },
    { title: "답이 없어 한 번 더", note: "아무도 답하지 않아 10분 넘게 지난 뒤 다시 보낸 횟수입니다.", values: m.nudges },
    { title: "답을 못 받은 질문", note: "물음표로 끝난 뒤 세 시간 안에 아무도 답하지 않은 횟수입니다.", values: m.unanswered },
  ].filter((l) => l.values.some((v) => v > 0));

  const nameOf = (i: number) => report.speakers[i];

  return (
    <Section>
      <Pair>
        <Figure
          title="답장 상대"
          note={`1.0은 각자의 답장 수로 예상되는 횟수입니다.${others === null ? "" : ` 메시지가 많은 ${speakers.length}명만 표시합니다.`}`}
        >
          <MatrixHeatmap
            names={names}
            counts={counts}
            ratios={ratios}
          />
        </Figure>

        <Figure
          title="주고받은 답장"
          note={others === null ? undefined : `메시지가 많은 ${speakers.length}명만 표시합니다.`}
        >
          <Chord
            names={names}
            colors={colors}
            counts={counts}
          />
        </Figure>
      </Pair>

      <Figure
        title="케미"
        note="배수는 예상 대비 답장 횟수입니다. 균형은 1에 가까울수록 서로 비슷하게 답한 사이입니다."
        views={[
          {
            id: "chart",
            label: "카드",
            render: () => pairs.length === 0 ? <Empty>아직 비교할 만큼 답장을 주고받은 사이가 없습니다.</Empty> : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {pairs.map((p) => (
                  <li
                    key={`${p.a}-${p.b}`}
                    className="min-w-0 rounded-2xl bg-paper-deep px-5 py-4"
                  >
                    <div className="flex items-baseline justify-between gap-4">
                      <p className="min-w-0 truncate font-bold">
                        {nameOf(p.a)}, {nameOf(p.b)}
                      </p>
                      <p className="shrink-0 text-lg font-extrabold tabular-nums">
                        {p.ratio.toFixed(2)}
                        배
                      </p>
                    </div>
                    <p className="mt-1.5 text-sm text-ink-3">
                      답장 {formatCount(p.mutual)}번, 균형 {p.reciprocity.toFixed(2)}, 중앙값 {formatReplyTime(p.medianMs, report.replies.resolutionMs)}
                    </p>
                  </li>
                ))}
              </ul>
            ),
          },
          {
            id: "table",
            label: "표",
            render: () => (
              <DataTable head={["두 사람", "주고받은 답장", "예상 대비", "균형", "답장 중앙값"]}>
                {pairs.map((p) => (
                  <DataRow
                    key={`${p.a}-${p.b}`}
                    cells={[
                      `${nameOf(p.a)}, ${nameOf(p.b)}`,
                      formatCount(p.mutual),
                      `${p.ratio.toFixed(2)}배`,
                      p.reciprocity.toFixed(2),
                      formatReplyTime(p.medianMs, report.replies.resolutionMs),
                    ]}
                  />
                ))}
              </DataTable>
            ),
          },
        ]}
      />

      <Influence report={report} />

      <Pair>
        <Figure
          title="먼저 시작한 대화"
          note={`30분 넘게 쉬었다가 시작된 대화 ${formatCount(sessions.sessions)}번 기준`}
        >
          {bars(sessions.opener, true)}
        </Figure>

        <Figure title="마지막으로 말한 대화">
          {bars(sessions.closer, true)}
        </Figure>
      </Pair>

      {(lulls.length > 0 || m.mentionTotal > 0) && (
        <Pair>
          {lulls.map((l) => (
            <Figure key={l.title} title={l.title} note={l.note}>
              {bars(l.values)}
            </Figure>
          ))}
          {m.mentionTotal > 0 && (
            <Figure title="많이 불린 사람" note="다른 사람이 @로 부른 횟수입니다.">
              {bars(m.mentioned)}
            </Figure>
          )}
        </Pair>
      )}
    </Section>
  );
}
