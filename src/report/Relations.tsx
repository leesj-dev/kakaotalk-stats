import { useMemo } from "react";
import type { Report } from "../analysis";
import { formatReplyTime } from "../analysis";
import { Chord } from "../charts/Chord";
import { DataRow, DataTable, Figure } from "../charts/Figure";
import { MatrixHeatmap } from "../charts/MatrixHeatmap";
import { RankedBars } from "../charts/RankedBars";
import { Section } from "./Section";
import { count, pct, useSpeakers } from "./useSpeakers";

export function Relations({ report }: { report: Report }) {
  const speakers = useSpeakers(report);
  const { network, sessions } = report;
  const S = report.speakers.length;

  // Compact the matrices down to the people actually on screen.
  const { counts, oe, names, colors } = useMemo(() => {
    const n = speakers.length;
    const counts = new Uint32Array(n * n);
    const oe = new Float64Array(n * n);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        counts[i * n + j] = network.matrix[speakers[i].index * S + speakers[j].index];
        oe[i * n + j] = network.oe[speakers[i].index * S + speakers[j].index];
      }
    }
    return {
      counts,
      oe,
      names: speakers.map((s) => s.name),
      colors: speakers.map((s) => s.color),
    };
  }, [speakers, network, S]);

  const pairs = network.pairs.filter((p) => speakers.some((s) => s.index === p.a) && speakers.some((s) => s.index === p.b)).slice(0, 8);

  if (speakers.length < 2 || network.total === 0) return null;

  const nameOf = (i: number) => report.speakers[i];

  return (
    <Section
      id="relations"
      numeral="04"
      title="관계"
      lede="누가 누구 말에 답하는지. 횟수를 그대로 세면 말 많은 사람이 모든 칸에서 1등이 되므로, 각자의 발화량으로 예상되는 횟수와 견줘서 봅니다."
    >
      <div className="grid gap-12 lg:grid-cols-[1.05fr_1fr] lg:gap-14">
        <Figure
          title="누가 누구에게 답하나"
          note="1.0은 ‘두 사람의 말수만 놓고 보면 딱 이만큼 답할 법한’ 수준입니다. 1보다 크면 그 이상으로 서로를 향해 말하고 있다는 뜻입니다."
        >
          <MatrixHeatmap
            names={names}
            counts={counts}
            oe={oe}
          />
        </Figure>

        <Figure
          title="오간 답장의 양"
          note="띠의 굵기가 두 사람이 주고받은 답장의 수입니다. 이쪽은 보정하지 않은 실제 분량이라, 옆의 격자와 짝을 이뤄 읽습니다."
        >
          <Chord
            names={names}
            colors={colors}
            counts={counts}
          />
        </Figure>
      </div>

      <Figure
        title="케미"
        note="양방향을 합친 값입니다. 상호성은 두 방향이 얼마나 고르게 오갔는지를 뜻하고, 1에 가까울수록 한쪽만 말을 거는 관계가 아닙니다."
        views={[
          {
            id: "chart",
            label: "카드",
            render: () => (
              <ul className="grid gap-px overflow-hidden rounded-sm bg-rule sm:grid-cols-2">
                {pairs.map((p) => (
                  <li
                    key={`${p.a}-${p.b}`}
                    className="bg-paper p-5"
                  >
                    <div className="flex items-baseline justify-between gap-4">
                      <p className="min-w-0 truncate text-[0.95rem] font-bold">
                        {nameOf(p.a)} <span className="text-ink-3">↔</span> {nameOf(p.b)}
                      </p>
                      <p className="shrink-0 text-[1.05rem] font-bold tabular-nums">
                        {p.oe.toFixed(2)}
                        <span className="ml-0.5 text-[0.6em] font-semibold text-ink-3">배</span>
                      </p>
                    </div>
                    <p className="mt-2 text-[0.74rem] text-ink-3">
                      답장 {count(p.mutual)}회 · 상호성 {p.reciprocity.toFixed(2)} · 중앙값 {formatReplyTime(p.medianMs, report.replies.resolutionMs)}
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
              <DataTable head={["두 사람", "주고받은 답장", "우연 대비", "상호성", "응답 중앙값"]}>
                {pairs.map((p) => (
                  <DataRow
                    key={`${p.a}-${p.b}`}
                    cells={[
                      `${nameOf(p.a)} ↔ ${nameOf(p.b)}`,
                      count(p.mutual),
                      `${p.oe.toFixed(2)}배`,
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

      <div className="grid gap-12 lg:grid-cols-2 lg:gap-14">
        <Figure
          title="대화를 먼저 여는 사람"
          note={`30분 넘게 조용하다가 다시 말이 시작된 지점을 대화 한 묶음의 시작으로 봅니다. 전체 ${count(sessions.sessions)}묶음.`}
        >
          <RankedBars
            data={speakers.map((s) => ({
              key: String(s.index),
              label: s.name,
              value: sessions.opener[s.index],
              color: s.color,
              sub: pct(report.traits[s.index].openerRate),
            }))}
            format={(v) => `${count(v)}번`}
          />
        </Figure>

        <Figure title="마지막 말을 하는 사람">
          <RankedBars
            data={speakers.map((s) => ({
              key: String(s.index),
              label: s.name,
              value: sessions.closer[s.index],
              color: s.color,
              sub: pct(report.traits[s.index].closerRate),
            }))}
            format={(v) => `${count(v)}번`}
          />
        </Figure>
      </div>
    </Section>
  );
}
