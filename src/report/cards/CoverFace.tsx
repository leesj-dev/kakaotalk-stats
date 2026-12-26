import type { Report } from "../../analysis";
import { formatCount } from "../../format";
import { fit, INNER, type FaceProps } from "./layout";
import { Facts } from "./parts";
import { coverMonths, coverYears } from "./sheet";

const SHEET = 400;
const LABEL = "text-[17px] font-semibold leading-none";

/** One day or more, darker the more was said. Undefined is outside the record. */
function Cell({ level, width, height }: { level: number | undefined; width: number; height: number }) {
  const gap = Math.max(2, Math.min(width, height) * 0.12);
  const r = Math.min(width, height);
  return (
    <span className="block" style={{ width, height, padding: gap / 2 }}>
      {level !== undefined && (
        <span
          className="block size-full"
          style={{
            borderRadius: `${r * 0.06}px ${r * 0.3}px ${r * 0.3}px ${r * 0.3}px`,
            background: level === 0 ? "transparent" : `rgb(25 28 32 / ${level.toFixed(2)})`,
            boxShadow: level === 0 ? "inset 0 0 0 1.5px rgb(25 28 32 / 0.16)" : undefined,
          }}
        />
      )}
    </span>
  );
}

/** Up to a year, which can touch 13 months: a small calendar for each month, as large as they fit. */
function MonthSheet({ time }: { time: Report["time"] }) {
  const months = coverMonths(time);
  const HEAD = 27;
  const GAP = 16;
  const sized = months.map((_, i) => {
    const columns = i + 1;
    const rows = Math.ceil(months.length / columns);
    return {
      columns,
      cell: Math.min((INNER - GAP * (columns - 1)) / columns / 7, ((SHEET - GAP * (rows - 1)) / rows - HEAD) / 6),
    };
  });
  const { columns, cell } = sized.reduce((best, s) => (s.cell > best.cell ? s : best));
  const spansYears = months[0].year !== months[months.length - 1].year;

  return (
    <div
      className="grid content-start justify-between"
      style={{ height: SHEET, gap: GAP, gridTemplateColumns: `repeat(${columns}, ${cell * 7}px)` }}
    >
      {months.map((m, i) => (
        <div key={`${m.year}-${m.month}`}>
          <p className={LABEL} style={{ height: HEAD }}>
            {spansYears && (i === 0 || m.month === 1) ? `${String(m.year).slice(2)}년 ${m.month}월` : `${m.month}월`}
          </p>
          <div className="flex flex-wrap" style={{ width: cell * 7 + 0.5 }}>
            {Array.from({ length: m.lead }, (_, b) => (
              <Cell key={`lead${b}`} level={undefined} width={cell} height={cell} />
            ))}
            {m.levels.map((level, d) => (
              <Cell key={d} level={level} width={cell} height={cell} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Longer: a band for each year with its months across, and weeks down each month while they fit. */
function YearSheet({ time }: { time: Report["time"] }) {
  const years = coverYears(time);
  const SIDE = 56;
  const HEAD = 26;
  const GAP = years.length > 6 ? 0 : 12;
  const width = (INNER - SIDE) / 12;
  const band = Math.min(150, (SHEET - HEAD - GAP * (years.length - 1)) / years.length);

  return (
    <div style={{ height: SHEET }}>
      <div className={`flex text-center ${LABEL}`} style={{ height: HEAD, paddingLeft: SIDE }}>
        {Array.from({ length: 12 }, (_, m) => (
          <span key={m} style={{ width }}>
            {m + 1}
          </span>
        ))}
      </div>
      <div className="flex flex-col" style={{ gap: GAP }}>
        {years.map(({ year, months }) => (
          <div key={year} className="flex" style={{ height: band }}>
            <p className={`self-center ${LABEL}`} style={{ width: SIDE }}>
              {year}
            </p>
            {months.map((cells, m) => (
              <div key={m} style={{ width }}>
                {cells.map((level, w) => (
                  <Cell key={w} level={level} width={width} height={band / cells.length} />
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The whole period as a calendar, so no two rooms get the same cover. */
export function CoverFace({ report, room, when, tone }: FaceProps) {
  const { overview, time } = report;
  return (
    <>
      <p
        className="line-clamp-2 font-extrabold leading-[1.12] tracking-[-0.045em]"
        style={{ fontSize: Math.max(44, fit(room, 76)) }}
      >
        {room}
      </p>
      <p className="mt-3 text-[23px] font-medium">{when}</p>

      <div className="mt-8" aria-hidden="true">
        {time.months.length <= 13 ? <MonthSheet time={time} /> : <YearSheet time={time} />}
      </div>

      <div className="mt-auto">
        <p
          className="font-extrabold leading-none tracking-[-0.055em]"
          style={{ fontSize: fit(`${formatCount(overview.messages)}개`, 92) }}
        >
          {formatCount(overview.messages)}
          <span className="ml-1.5 text-[34px] tracking-normal">개</span>
        </p>
        <div className="mt-6">
          <Facts
            tone={tone}
            columns={3}
            items={[
              [
                "글자 수",
                overview.characters >= 100_000
                  ? `${formatCount(Math.round(overview.characters / 10_000))}만 자`
                  : `${formatCount(overview.characters)}자`,
              ],
              ["대화한 날", `${formatCount(overview.activeDays)}일`],
              ["대화한 날 평균", `${formatCount(Math.round(overview.perActiveDay))}개`],
            ]}
          />
        </div>
      </div>
    </>
  );
}
