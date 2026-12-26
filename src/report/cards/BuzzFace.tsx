import { crazesOf, dayIndexToParts } from "../../analysis";
import { formatCount } from "../../format";
import { fit, toneOf, type FaceProps } from "./layout";

/** Crazes along the months they lasted. */
export function BuzzFace({ report, tone }: FaceProps) {
  const buzz = report.buzz!;
  const periods = buzz.periods!;
  const P = periods.keys.length;
  const all = crazesOf(buzz);
  const words = all.sort((a, b) => b.total - a.total).slice(0, 7);
  const lead = words[0];
  // A week belongs to the month most of it falls in, but not to one after the last message.
  const { days } = report.time;
  const midweek = (key: number) => Math.min(days[days.length - 1], Math.max(days[0], key + 3));
  const monthOf = (p: number) =>
    periods.unit === "month" ? (periods.keys[p] % 12) + 1 : dayIndexToParts(midweek(periods.keys[p])).month;
  const span = (from: number, to: number) =>
    monthOf(from) === monthOf(to) ? `${monthOf(from)}월` : `${monthOf(from)}월~${monthOf(to)}월`;

  return (
    <>
      <p className="text-[27px] font-semibold">가장 유행한 말</p>
      <p
        className="mt-1 whitespace-nowrap font-extrabold leading-[1.12] tracking-[-0.055em]"
        style={{ fontSize: fit(lead.word, 150) }}
      >
        {lead.word}
      </p>
      <p className="mt-3 text-[24px]">
        {formatCount(lead.total)}번, 처음 쓴 사람{" "}
        <strong className="font-extrabold">{report.speakers[lead.people[0].speaker]}</strong>
      </p>

      <ul className="mt-9 flex flex-1 flex-col justify-between">
        {words.map((w) => {
          const from = (w.since / P) * 100;
          const width = Math.max(4, ((w.until - w.since + 1) / P) * 100);
          return (
            <li key={w.word}>
              <div className="flex items-baseline justify-between gap-4">
                <span className="truncate text-[27px] font-extrabold tracking-[-0.03em]">{w.word}</span>
                <span className={`shrink-0 text-[19px] ${toneOf(tone).soft}`}>
                  {span(w.since, w.until)}, {formatCount(w.total)}번
                </span>
              </div>
              <div className="relative mt-1.5 h-5 rounded-full bg-[#f3cf2f]">
                <span
                  className="absolute inset-y-0 rounded-[3px_10px_10px_10px] bg-now-ink"
                  style={{ left: `${Math.min(from, 100 - width)}%`, width: `${width}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <div className={`mt-3 flex justify-between text-[18px] ${toneOf(tone).soft}`}>
        <span>{monthOf(0)}월</span>
        <span>{monthOf(P - 1)}월</span>
      </div>
    </>
  );
}
