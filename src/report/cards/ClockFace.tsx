import { sum, WEEKDAY_LABELS } from "../../analysis";
import { formatHour, formatPercent } from "../../format";
import { INNER, toneOf, type FaceProps } from "./layout";
import { Facts, Heading } from "./parts";

/** 24 hours around a dial, midnight on top. */
export function ClockFace({ report, tone }: FaceProps) {
  const { time } = report;
  const max = Math.max(1, ...time.byHour);
  const total = Math.max(1, sum(time.byHour));
  const share = (from: number, to: number) => sum(time.byHour.subarray(from, to)) / total;
  const averages = WEEKDAY_LABELS.map((_, d) =>
    time.weekdayOccurrences[d] === 0 ? 0 : time.byWeekday[d] / time.weekdayOccurrences[d],
  );
  const topDay = averages.indexOf(Math.max(...averages));

  const C = INNER / 2;
  const IN = 104;
  const OUT = 200;
  const wedge = (h: number, r: number) => {
    const at = (deg: number, radius: number) => {
      const a = ((deg - 90) * Math.PI) / 180;
      return `${(C + radius * Math.cos(a)).toFixed(2)} ${(C + radius * Math.sin(a)).toFixed(2)}`;
    };
    const [a, b] = [h * 15 + 1.4, h * 15 + 13.6];
    return `M${at(a, IN)}L${at(a, r)}A${r} ${r} 0 0 1 ${at(b, r)}L${at(b, IN)}A${IN} ${IN} 0 0 0 ${at(a, IN)}Z`;
  };

  return (
    <>
      <Heading>언제 말했나</Heading>
      <svg viewBox={`0 0 ${INNER} ${INNER}`} width={INNER} height={INNER} className="mt-4" aria-hidden="true">
        {Array.from(time.byHour, (v, h) => (
          <g key={h}>
            <path d={wedge(h, OUT)} fill="#262a2f" />
            <path
              d={wedge(h, IN + Math.max(3, (v / max) * (OUT - IN)))}
              fill={h === time.busiestHour ? "#ffe14d" : "#a5acb4"}
            />
          </g>
        ))}
        {[0, 6, 12, 18].map((h) => {
          const a = ((h * 15 - 90) * Math.PI) / 180;
          return (
            <text
              key={h}
              x={C + (OUT + 15) * Math.cos(a)}
              y={C + (OUT + 15) * Math.sin(a) + 7}
              textAnchor="middle"
              fontSize="19"
              fill="#c3c8ce"
            >
              {h}
            </text>
          );
        })}
        <text x={C} y={C - 16} textAnchor="middle" fontSize="20" fill="#c3c8ce">
          가장 많이 말한 시간
        </text>
        <text x={C} y={C + 32} textAnchor="middle" fontSize="42" fontWeight="800" letterSpacing="-1.5" fill="#ffe14d">
          {formatHour(time.busiestHour)}
        </text>
      </svg>

      <div className="mt-5 grid grid-cols-7 items-end gap-2.5" style={{ height: 118 }}>
        {averages.map((v, d) => (
          <div key={d} className="flex h-full flex-col justify-end gap-2 text-center text-[19px]">
            <div
              className="w-full"
              style={{
                height: `${Math.max(3, (v / Math.max(1, averages[topDay])) * 78)}px`,
                borderRadius: "3px 10px 10px 10px",
                background: d === topDay ? "#ffe14d" : "#626a73",
              }}
            />
            <span className={d === topDay ? "font-extrabold" : toneOf(tone).soft}>{WEEKDAY_LABELS[d]}</span>
          </div>
        ))}
      </div>

      <div className="mt-auto">
        <Facts
          tone={tone}
          columns={4}
          items={[0, 6, 12, 18].map((h) => [`${h}~${h + 6}시`, formatPercent(share(h, h + 6))])}
        />
      </div>
    </>
  );
}
