import { pairFloor } from "../../analysis";
import { seriesColor } from "../../charts/palette";
import { formatCount, formatPercent, formatReplyTime } from "../../format";
import { fastestReplier } from "../useSpeakers";
import { toneOf, type FaceProps } from "./layout";
import { Heading, Portrait } from "./parts";

/** Who answers whom, or for two people, how the two sides differ. */
export function ChemistryFace(props: FaceProps) {
  return props.speakers.length === 2 ? <TwoSides {...props} /> : <BestPairs {...props} />;
}

function TwoSides({ report, speakers, tone }: FaceProps) {
  const { traits, moments } = report;
  const [a, b] = speakers;
  const rows: Array<[string, number, number, (v: number) => string]> = [
    ["먼저 시작한 대화", traits[a.index].openerRate, traits[b.index].openerRate, formatPercent],
    ["마지막 말", traits[a.index].closerRate, traits[b.index].closerRate, formatPercent],
    ["1분 안에 답장", traits[a.index].replyWithin1min, traits[b.index].replyWithin1min, formatPercent],
    ["침묵을 깬 횟수", moments.icebreaks[a.index], moments.icebreaks[b.index], (v) => `${formatCount(v)}번`],
    ["물음표", traits[a.index].questionRate, traits[b.index].questionRate, formatPercent],
    ["평균 길이", traits[a.index].meanLength, traits[b.index].meanLength, (v) => `${v.toFixed(0)}자`],
  ];
  return (
    <>
      <Heading>둘의 차이</Heading>
      <div className="mt-6 flex items-center justify-between gap-4">
        {[a, b].map((s) => (
          <div key={s.index} className="flex min-w-0 items-center gap-3">
            <Portrait name={report.speakers[s.index]} color={s.color} />
            <span className="truncate text-[25px] font-extrabold">{report.speakers[s.index]}</span>
          </div>
        ))}
      </div>
      <ul className="mt-6 flex flex-1 flex-col justify-between">
        {rows.map(([label, va, vb, format]) => {
          const [x, y] = [va, vb].map((v) => (Number.isFinite(v) ? v : 0));
          const left = x + y === 0 ? 50 : (x / (x + y)) * 100;
          return (
            <li key={label}>
              <div className="flex items-baseline justify-between text-[28px] font-extrabold">
                <span>{format(va)}</span>
                <span className={`text-[20px] font-medium ${toneOf(tone).soft}`}>{label}</span>
                <span>{format(vb)}</span>
              </div>
              <div className="mt-2 flex h-8 gap-1">
                <span className="rounded-[16px_5px_5px_16px]" style={{ width: `${left}%`, background: a.color }} />
                <span className="flex-1 rounded-[5px_16px_16px_5px]" style={{ background: b.color }} />
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function BestPairs({ report, tone }: FaceProps) {
  const { network, replies, traits } = report;
  const pairs = network.pairs.filter((p) => p.mutual >= pairFloor(network) && Number.isFinite(p.ratio)).slice(0, 5);
  const best = pairs[0];
  const color = (s: number) => seriesColor(report.slot[s]);
  const fastest = fastestReplier(report);
  if (best === undefined) return <Heading>케미</Heading>;
  const most = Math.max(...pairs.map((p) => p.ratio));

  return (
    <>
      <Heading>최고의 케미</Heading>
      <div className="mt-8 flex items-center">
        <Portrait name={report.speakers[best.a]} color={color(best.a)} size={148} />
        <span className="-ml-6 rounded-[62px] bg-white p-1.5">
          <Portrait name={report.speakers[best.b]} color={color(best.b)} size={148} />
        </span>
      </div>
      <p className="mt-6 truncate text-[38px] font-extrabold tracking-[-0.03em]">
        {report.speakers[best.a]}, {report.speakers[best.b]}
      </p>
      <p className={`mt-2 text-[23px] leading-snug ${toneOf(tone).soft}`}>
        서로 {formatCount(best.mutual)}번 답했고, 말수로 예상한 횟수의 {best.ratio.toFixed(2)}배입니다
      </p>

      <ul className="flex flex-1 flex-col justify-evenly py-5">
        {pairs.slice(1).map((p) => (
          <li key={`${p.a}-${p.b}`}>
            <div className="flex items-baseline justify-between gap-4">
              <span className="truncate text-[24px] font-bold">
                {report.speakers[p.a]}, {report.speakers[p.b]}
              </span>
              <span className={`shrink-0 text-[20px] ${toneOf(tone).soft}`}>
                {p.ratio.toFixed(2)}배, {formatCount(p.mutual)}번
              </span>
            </div>
            <div className="mt-2 flex h-4 gap-1" style={{ width: `${(p.ratio / most) * 100}%` }}>
              <span className="flex-1 rounded-[3px_4px_4px_8px]" style={{ background: color(p.a) }} />
              <span className="flex-1 rounded-[4px_8px_8px_4px]" style={{ background: color(p.b) }} />
            </div>
          </li>
        ))}
      </ul>

      {fastest !== null && (
        <p className="border-t-2 border-[#e2e5e9] pt-5 text-[23px] leading-snug">
          답장이 가장 빠른 사람은 <strong className="font-extrabold">{report.speakers[fastest]}</strong>, 1분 안에 답한
          비율 {formatPercent(traits[fastest].replyWithin1min)}
          {replies.medianResolvable && `, 중앙값 ${formatReplyTime(traits[fastest].replyMedian, replies.resolutionMs)}`}
        </p>
      )}
    </>
  );
}
