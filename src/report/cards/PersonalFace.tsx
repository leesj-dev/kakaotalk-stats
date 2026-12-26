import type { Report } from "../../analysis";
import { formatCount, formatHour, formatPercent } from "../../format";
import { personOf, profileLines } from "../person";
import type { SpeakerView } from "../useSpeakers";
import { fit, INNER } from "./layout";
import { Facts, HourColumns } from "./parts";

/** One person's own card, in their colour. */
export function PersonalFace({ report, speaker }: { report: Report; speaker: SpeakerView }) {
  const s = speaker.index;
  const p = personOf(report, s);
  const t = report.traits[s];
  const m = report.moments;
  const laugh = report.words?.laughter[s];
  const lines = profileLines(report, p, { words: 4, habits: 3 });

  return (
    <>
      <div className="-mx-11 -mt-12 shrink-0 px-11 pb-7 pt-11 text-white" style={{ background: speaker.color }}>
        <div className="flex items-baseline justify-between gap-5">
          <p
            className="truncate font-extrabold leading-[1.15] tracking-[-0.045em]"
            style={{ fontSize: fit(report.speakers[s], 62, INNER - 130) }}
          >
            {report.speakers[s]}
          </p>
          <p className="shrink-0 text-[24px] font-semibold">
            {report.overview.speakers}명 중 {p.rank}위
          </p>
        </div>
        <p
          className="mt-3 font-extrabold leading-none tracking-[-0.055em]"
          style={{ fontSize: fit(`${formatCount(t.messages)}개`, 88) }}
        >
          {formatCount(t.messages)}
          <span className="ml-1.5 text-[32px] tracking-normal">개</span>
        </p>
        <p className="mt-2.5 text-[22px]">전체 메시지의 {formatPercent(t.share, 1)}</p>
      </div>

      {p.titles.length > 0 && (
        // One row of whole titles; those that do not fit wrap out of sight.
        <ul className="mt-6 flex h-[48px] shrink-0 flex-wrap gap-x-2 gap-y-4 overflow-hidden">
          {p.titles.slice(0, 6).map((x) => (
            <li
              key={x.id}
              className="rounded-[4px_18px_18px_18px] bg-now px-4 py-2 text-[21px] font-extrabold tracking-[-0.02em]"
            >
              {x.label}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-6">
        <Facts
          tone="paper"
          columns={3}
          items={[
            ["말한 날", `${formatCount(m.attendance[s].days)}일`],
            ["연속", `${formatCount(m.attendance[s].streak?.days ?? 0)}일`],
            ["하루의 주인공", `${formatCount(m.dayTops[s])}일`],
            ["ㅋ, ㅎ", `${formatCount(laugh?.letters ?? 0)}자`],
            ["평균 길이", `${t.meanLength.toFixed(1)}자`],
            ["1분 내 답장", formatPercent(t.replyWithin1min)],
          ]}
        />
      </div>

      <div className="mt-6">
        <HourColumns hours={p.hours} peak={p.peakHour} color={speaker.color} rest="#c3c8ce" height={60} />
        <p className="mt-2 text-[19px] text-[#59616a]">
          가장 많이 말한 시간 <strong className="font-extrabold text-now-ink">{formatHour(p.peakHour)}</strong>
        </p>
      </div>

      <dl className="mt-auto space-y-2 pt-4 text-[21px]">
        {lines.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[5.4rem_1fr] gap-3">
            <dt className="text-[#59616a]">{label}</dt>
            <dd className="truncate font-bold">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
