import { seriesColor } from "../../charts/palette";
import { formatCount, formatPercent } from "../../format";
import { fit, toneOf, type FaceProps } from "./layout";
import { Heading } from "./parts";

/** Everyone laughs a line of exactly their own average length. */
export function LaughterFace({ report, speakers, tone }: FaceProps) {
  const laughter = report.words!.laughter;
  const total = laughter.reduce((n, l) => n + l.letters, 0);
  // Whoever laughed, not only those of the most talkative few who did.
  const everyone = report.order.filter((s) => laughter[s].letters > 0);
  const longest = everyone.reduce((best, s) => (laughter[s].longest > laughter[best].longest ? s : best), everyone[0]);
  const talkers = speakers.filter((s) => laughter[s.index].letters > 0).map((s) => s.index);
  const rows = (talkers.length > 0 ? talkers : everyone.slice(0, 5))
    .map((index) => ({ index, color: seriesColor(report.slot[index]) }))
    .sort((a, b) => laughter[b.index].rate - laughter[a.index].rate);
  if (longest === undefined) return <Heading>웃음 결산</Heading>;

  return (
    <>
      <Heading>웃음 결산</Heading>
      <p
        className="mt-6 font-extrabold leading-none tracking-[-0.055em] text-now"
        style={{ fontSize: fit(`${formatCount(total)}자`, 118) }}
      >
        {formatCount(total)}
        <span className="ml-2 text-[38px] tracking-normal text-white">자</span>
      </p>
      <p className={`mt-3 text-[23px] ${toneOf(tone).soft}`}>ㅋ, ㅎ 합계</p>

      <ul className="flex flex-1 flex-col justify-evenly py-6">
        {rows.slice(0, 5).map((s) => {
          const l = laughter[s.index];
          const letters = Math.max(1, Math.min(14, Math.round(l.meanLength)));
          return (
            <li key={s.index}>
              <div className="flex items-baseline justify-between gap-4 text-[20px]">
                <span className="truncate text-[24px] font-bold">{report.speakers[s.index]}</span>
                <span className={`shrink-0 ${toneOf(tone).soft}`}>
                  메시지의 {formatPercent(l.rate)}, 평균 {l.meanLength.toFixed(1)}자
                </span>
              </div>
              <p
                className="mt-1.5 w-fit rounded-[5px_24px_24px_24px] px-5 py-1 font-extrabold leading-[1.3] tracking-[-0.02em] text-white"
                style={{ background: s.color, fontSize: rows.length <= 3 ? Math.min(60, 420 / letters) : 32 }}
              >
                {"ㅋ".repeat(letters)}
              </p>
            </li>
          );
        })}
      </ul>

      <p className="flex shrink-0 gap-2 text-[23px]">
        <span className="shrink-0">한 번에 {formatCount(laughter[longest].longest)}자, 가장 긴 웃음은</span>
        <strong className="truncate font-extrabold">{report.speakers[longest]}</strong>
      </p>
    </>
  );
}
