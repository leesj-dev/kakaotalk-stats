import { Popover } from "@base-ui/react/popover";
import { useState } from "react";
import { titleFloor, type Report } from "../analysis";
import { DataRow, DataTable } from "../charts/DataTable";
import { Figure } from "../charts/Figure";
import { HeatTable } from "../charts/HeatTable";
import { HourStrip } from "../charts/HourStrip";
import { Avatar } from "../components/Avatar";
import { PANEL } from "../components/Popover";
import { Select } from "../components/Select";
import { formatCount, formatHour, formatPercent } from "../format";
import { formatDays, formatShare, MEASURES, type Measure } from "./measures";
import { personOf, profileLines } from "./person";
import { Section } from "./Section";
import { TitleList } from "./TitleList";
import { useSpeakers, type SpeakerView } from "./useSpeakers";

export function People({ report }: { report: Report }) {
  const speakers = useSpeakers(report);
  const floor = titleFloor(report.overview.messages);
  const tooQuiet = speakers.some((s) => report.traits[s.index].messages < floor);
  const measured = MEASURES.filter((m) => speakers.some((s) => m.get(report, report.traits[s.index]) > 0));

  return (
    <Section>
      <div className="grid gap-4 lg:grid-cols-2">
        {speakers.map((speaker) => (
          <ProfileCard key={speaker.index} report={report} speaker={speaker} />
        ))}
      </div>

      {speakers.length >= 2 && <Versus report={report} speakers={speakers} measures={measured} />}

      {speakers.length >= 3 && (
        <Figure title="모두 비교">
          <HeatTable
            columns={speakers.map((s) => ({ key: String(s.index), label: s.name }))}
            rows={measured
              .filter((m) => m.noBar !== true)
              .map((m) => ({
                key: m.key,
                label: m.label,
                hint: m.hint,
                values: speakers.map((s) => m.get(report, report.traits[s.index])),
                format: (v) => m.format(v, report),
              }))}
          />
        </Figure>
      )}

      <Figure
        title="칭호"
        note={tooQuiet ? `메시지가 ${formatCount(floor)}개 미만인 사람은 제외했습니다.` : undefined}
        views={[
          { id: "chart", label: "카드", render: () => <TitleList report={report} titles={report.titles} /> },
          {
            id: "table",
            label: "표",
            render: () => (
              <DataTable head={["칭호", "받은 사람", "기준", "값"]}>
                {report.titles.map((t) => (
                  <DataRow key={t.id} cells={[t.label, report.speakers[t.speaker], t.caption, t.value]} />
                ))}
              </DataTable>
            ),
          },
        ]}
      />
    </Section>
  );
}

/** Two people, measure by measure, growing out from the middle. */
function Versus({ report, speakers, measures }: { report: Report; speakers: SpeakerView[]; measures: Measure[] }) {
  const [picked, setPicked] = useState<[number, number]>([speakers[0].index, speakers[1].index]);
  // A narrower range can drop someone who was picked.
  const a = speakers.find((s) => s.index === picked[0]) ?? speakers[0];
  const b = speakers.find((s) => s.index === picked[1] && s !== a) ?? speakers.find((s) => s !== a)!;

  const picker = (side: 0 | 1, self: SpeakerView, other: SpeakerView) => (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar name={self.name} color={self.color} />
      <Select
        label={side === 0 ? "왼쪽 사람" : "오른쪽 사람"}
        options={speakers.map((s) => ({ value: s.index, label: s.name }))}
        value={self.index}
        onChange={(next) => {
          // Picking the person on the other side swaps the two.
          const rest = next === other.index ? self.index : other.index;
          setPicked(side === 0 ? [next, rest] : [rest, next]);
        }}
      />
    </div>
  );

  return (
    <Figure title="두 사람 비교">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        {picker(0, a, b)}
        {picker(1, b, a)}
      </div>
      <dl className="space-y-3">
        {measures.map((m) => {
          const [va, vb] = [a, b].map((s) => m.get(report, report.traits[s.index]));
          const max = Math.max(Number.isFinite(va) ? va : 0, Number.isFinite(vb) ? vb : 0, Number.EPSILON);
          const best = m.noBar === true ? Math.min(...[va, vb].filter(Number.isFinite)) : max;
          const side = (v: number, color: string, left: boolean) => (
            <div className={["flex min-w-0 items-center gap-2.5", left ? "flex-row-reverse" : ""].join(" ")}>
              {m.noBar !== true && Number.isFinite(v) && (
                <div
                  className={[
                    "h-5 min-w-1 shrink-0",
                    left ? "rounded-[10px_10px_3px_10px]" : "rounded-[3px_10px_10px_10px]",
                  ].join(" ")}
                  style={{ width: `calc((100% - 4.5rem) * ${v / max})`, background: color }}
                />
              )}
              <span className={["tnum whitespace-nowrap text-sm", v === best ? "font-bold" : "text-ink-3"].join(" ")}>
                {Number.isFinite(v) ? m.format(v, report) : "—"}
              </span>
            </div>
          );
          return (
            <div key={m.key} className="grid grid-cols-2 items-center gap-x-2 gap-y-1 sm:grid-cols-[1fr_9.5rem_1fr]">
              <dt className="col-span-2 text-center text-sm font-medium sm:order-2 sm:col-span-1">{m.label}</dt>
              <dd className="sm:order-1">{side(va, a.color, true)}</dd>
              <dd className="sm:order-3">{side(vb, b.color, false)}</dd>
            </div>
          );
        })}
      </dl>
    </Figure>
  );
}

function ProfileCard({ report, speaker }: { report: Report; speaker: SpeakerView }) {
  const traits = report.traits[speaker.index];
  const p = personOf(report, speaker.index);
  const attendance = report.moments.attendance[speaker.index];

  const facts: Array<[string, string]> = [
    ["말한 날", formatDays(attendance.days)],
    ["평균 길이", `${traits.meanLength.toFixed(1)}자`],
    ["ㅋ, ㅎ", formatShare(traits.laughRate)],
    ["1분 안에 답장", formatPercent(traits.replyWithin1min)],
    ["대화 시작", formatPercent(traits.openerRate)],
    ["마지막 말", formatPercent(traits.closerRate)],
  ];
  const lines = profileLines(report, p, { words: 6, habits: 4 });

  return (
    <article className="flex min-w-0 flex-col rounded-3xl bg-paper-deep p-5 sm:p-6">
      <header className="flex items-center gap-3">
        <Avatar name={speaker.name} color={speaker.color} />
        <div className="min-w-0">
          <h3 className="truncate text-lg font-extrabold">{speaker.name}</h3>
          <p className="tnum text-sm text-ink-3">
            {formatCount(traits.messages)}개, {formatPercent(traits.share, 1)}
          </p>
        </div>
      </header>

      {p.titles.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-1.5">
          {p.titles.map((t) => (
            <li key={t.id}>
              <Popover.Root>
                <Popover.Trigger openOnHover delay={100} className="bubble bg-paper px-3 py-1.5 text-sm font-semibold">
                  {t.label}
                </Popover.Trigger>
                <Popover.Portal>
                  <Popover.Positioner sideOffset={6} collisionPadding={16} className="z-40">
                    <Popover.Popup className={`${PANEL} max-w-(--available-width) px-3 py-2 text-[0.8125rem]`}>
                      {t.caption} {t.value}
                    </Popover.Popup>
                  </Popover.Positioner>
                </Popover.Portal>
              </Popover.Root>
            </li>
          ))}
        </ul>
      )}

      <dl className="mt-5 grid grid-cols-3 gap-x-3 gap-y-4">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-[0.8125rem] text-ink-3">{label}</dt>
            <dd className="tnum mt-0.5 font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6">
        <p className="mb-2 text-[0.8125rem] text-ink-3">가장 많이 말하는 시간 {formatHour(p.peakHour)}</p>
        <HourStrip hours={p.hours} color={speaker.color} />
      </div>

      {lines.length > 0 && (
        <dl className="mt-5 space-y-2 text-[0.9375rem]">
          {lines.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[4.5rem_1fr] gap-3">
              <dt className="text-ink-3">{label}</dt>
              <dd className="min-w-0 font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </article>
  );
}
