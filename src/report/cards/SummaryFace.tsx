import { crazesOf } from "../../analysis";
import { formatCount, formatHour, formatPercent, formatReplyTime } from "../../format";
import { titlesUpTo } from "../person";
import { laughterLetters } from "../totals";
import { fit, INNER, toneOf, type FaceProps } from "./layout";
import { Facts, HourColumns } from "./parts";

/** Everything on one picture, for whoever will only post one. */
export function SummaryFace({ report, speakers, room, when, tone }: FaceProps) {
  const { overview, time, words, buzz, moments } = report;
  const total = overview.messages;
  const crazes =
    buzz === null
      ? []
      : crazesOf(buzz)
          .sort((a, b) => b.total - a.total)
          .map((w) => w.word);
  const top = (words?.top ?? []).slice(0, 5).map((w) => w.word);
  const hot = crazes.slice(0, 4);
  const letters = laughterLetters(report);
  const rest = total - speakers.reduce((n, s) => n + report.traits[s.index].messages, 0);

  return (
    <>
      <p className="shrink-0 truncate text-[36px] font-extrabold leading-tight tracking-[-0.04em]">{room}</p>
      <p className="mt-1 text-[20px]">{when}</p>

      <div className="mt-6 rounded-[6px_30px_30px_30px] bg-now-ink px-7 py-6 text-white">
        <p
          className="font-extrabold leading-none tracking-[-0.05em] text-now"
          style={{ fontSize: fit(`${formatCount(total)}개`, 78, INNER - 56) }}
        >
          {formatCount(total)}
          <span className="ml-1.5 text-[28px] tracking-normal text-white">개</span>
        </p>
        <div className="mt-5 flex h-7 gap-1">
          {speakers.map((s) => (
            <span
              key={s.index}
              className="rounded-md"
              style={{ flex: Math.max(report.traits[s.index].messages, total * 0.01), background: s.color }}
            />
          ))}
          {rest > 0 && <span className="rounded-md" style={{ flex: rest, background: "var(--c-s-other)" }} />}
        </div>
        <ul className="mt-3.5 grid grid-cols-2 gap-x-5 gap-y-1 text-[19px]">
          {speakers.slice(0, 4).map((s) => (
            <li key={s.index} className="flex min-w-0 items-center gap-2">
              <span className="size-3 shrink-0 rounded-[4px]" style={{ background: s.color }} />
              <span className="truncate">{report.speakers[s.index]}</span>
              <span className="shrink-0">{formatPercent(report.traits[s.index].share)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-7">
        <Facts
          tone={tone}
          columns={3}
          items={[
            ["대화한 날", `${formatCount(overview.activeDays)}일`],
            ["하루 최다", `${formatCount(time.peakDay?.count ?? 0)}개`],
            ["연속 대화", `${formatCount(time.longestStreak?.days ?? 0)}일`],
            ["ㅋ, ㅎ", `${formatCount(letters)}자`],
            ["답장 중앙값", formatReplyTime(report.replies.overallMedian, report.replies.resolutionMs)],
            moments.calls.total > 0
              ? ["통화", `${formatCount(moments.calls.total)}번`]
              : ["사진", `${formatCount(report.media.items.photo)}장`],
          ]}
        />
      </div>

      <div className="mt-7">
        <HourColumns hours={time.byHour} peak={time.busiestHour} color="#191c20" rest="#c9a91c" height={62} />
        <p className="mt-2 text-[19px]">
          가장 많이 말한 시간 <strong className="font-extrabold">{formatHour(time.busiestHour)}</strong>
        </p>
      </div>

      <dl className="mt-auto space-y-3 pt-4 text-[22px]">
        {(
          [
            ["유행어", hot],
            ["단어", top],
            ["칭호", titlesUpTo(report, 3).map((t) => `${report.speakers[t.speaker]} ${t.label}`)],
          ] as Array<[string, string[]]>
        )
          .filter(([, list]) => list.length > 0)
          .map(([label, list]) => (
            <div key={label} className="grid grid-cols-[4.6rem_1fr] gap-3">
              <dt className={toneOf(tone).soft}>{label}</dt>
              <dd className="line-clamp-2 font-extrabold leading-snug tracking-[-0.02em]">{list.join(", ")}</dd>
            </div>
          ))}
      </dl>
    </>
  );
}
