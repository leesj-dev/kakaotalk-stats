import type { AwardedTitle, Report } from "../../analysis";
import { formatDuration, formatReplyTime, pairFloor, WEEKDAY_LABELS } from "../../analysis";
import { dayIndex, dayIndexToParts } from "../../analysis/dates";
import { seriesColor } from "../../charts/palette";
import { hourName, wholeMinutes } from "../format";
import { personOf, titlesByPerson } from "../person";
import { count, fastestReplier, pct, titleEach, type SpeakerView } from "../useSpeakers";
import { coverMonths, coverYears } from "./sheet";
import { Face, fit, Heading, HEIGHT, INNER, toneOf, type Tone } from "./Card";

export interface FaceProps {
  report: Report;
  speakers: SpeakerView[];
  room: string;
  /** the period in words */
  when: string;
  tone: Tone;
}

const dateOf = (day: number, year: boolean) => {
  const { year: y, month, date } = dayIndexToParts(day);
  return year ? `${y}. ${month}. ${date}.` : `${month}월 ${date}일`;
};

const COLUMNS = { 2: "grid-cols-2 gap-x-6", 3: "grid-cols-3 gap-x-4", 4: "grid-cols-4 gap-x-4" } as const;

function Facts({ items, tone, columns = 2 }: { items: Array<[string, string]>; tone: Tone; columns?: 2 | 3 | 4 }) {
  return (
    <dl className={`grid shrink-0 gap-y-4 ${COLUMNS[columns]}`}>
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className={`text-[19px] ${toneOf(tone).soft}`}>{label}</dt>
          <dd className={`mt-0.5 truncate font-extrabold tracking-[-0.035em] ${columns === 2 ? "text-[31px]" : "text-[28px]"}`}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// ---------------------------------------------------------------------------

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
    return { columns, cell: Math.min((INNER - GAP * (columns - 1)) / columns / 7, ((SHEET - GAP * (rows - 1)) / rows - HEAD) / 6) };
  });
  const { columns, cell } = sized.reduce((best, s) => (s.cell > best.cell ? s : best));
  const spansYears = months[0].year !== months[months.length - 1].year;

  return (
    <div className="grid content-start justify-between" style={{ height: SHEET, gap: GAP, gridTemplateColumns: `repeat(${columns}, ${cell * 7}px)` }}>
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
          <span key={m} style={{ width }}>{m + 1}</span>
        ))}
      </div>
      <div className="flex flex-col" style={{ gap: GAP }}>
        {years.map(({ year, months }) => (
          <div key={year} className="flex" style={{ height: band }}>
            <p className={`self-center ${LABEL}`} style={{ width: SIDE }}>{year}</p>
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
export function Cover({ report, room, when, tone }: FaceProps) {
  const { overview, time } = report;
  return (
    <>
      <p className="line-clamp-2 font-extrabold leading-[1.12] tracking-[-0.045em]" style={{ fontSize: Math.max(44, fit(room, 76)) }}>
        {room}
      </p>
      <p className="mt-3 text-[23px] font-medium">{when}</p>

      <div className="mt-8" aria-hidden="true">
        {time.months.length <= 13 ? <MonthSheet time={time} /> : <YearSheet time={time} />}
      </div>

      <div className="mt-auto">
        <p className="font-extrabold leading-none tracking-[-0.055em]" style={{ fontSize: fit(`${count(overview.messages)}개`, 92) }}>
          {count(overview.messages)}
          <span className="ml-1.5 text-[34px] tracking-normal">개</span>
        </p>
        <div className="mt-6">
          <Facts
            tone={tone}
            columns={3}
            items={[
              ["글자 수", overview.characters >= 100_000 ? `${count(Math.round(overview.characters / 10_000))}만 자` : `${count(overview.characters)}자`],
              ["대화한 날", `${count(overview.activeDays)}일`],
              ["대화한 날 평균", `${count(Math.round(overview.perActiveDay))}개`],
            ]}
          />
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------

/** A chat room in which each person's bubble is as tall as their share of it. */
export function Share({ report, speakers }: FaceProps) {
  const total = report.overview.messages;
  const rest = report.traits.reduce((n, t) => n + t.messages, 0) - speakers.reduce((n, s) => n + report.traits[s.index].messages, 0);
  const others = report.overview.speakers - speakers.length;
  const rows = speakers.map((s) => ({ key: s.index, name: report.speakers[s.index], n: report.traits[s.index].messages, color: s.color }));
  if (rest > 0) rows.push({ key: -1, name: `그 외 ${others}명`, n: rest, color: "var(--c-s-other)" });

  const GAP = 10;
  const LEAST = 58;
  const room = HEIGHT - 222 - GAP * (rows.length - 1);
  // Whoever is under the smallest readable height gets it; the rest share what is left.
  const small = rows.filter((r) => (r.n / total) * room < LEAST);
  const big = total - small.reduce((n, r) => n + r.n, 0);
  const heightOf = (n: number) => ((n / total) * room < LEAST ? LEAST : Math.max(LEAST, (n / Math.max(1, big)) * (room - small.length * LEAST)));

  return (
    <>
      <Heading>누가 많이 말했나</Heading>
      <div className="mt-8 flex flex-col" style={{ gap: GAP }}>
        {rows.map((r, i) => {
          const h = heightOf(r.n);
          const right = i % 2 === 1;
          const roomy = h >= 128;
          return (
            <div
              key={r.key}
              className={["flex justify-between text-white", right ? "self-end" : "self-start", roomy ? "flex-col px-7 py-5" : "items-center px-7"].join(" ")}
              style={{ width: "88%", height: h, background: r.color, borderRadius: right ? "30px 30px 6px 30px" : "6px 30px 30px 30px" }}
            >
              <span className={`truncate text-[27px] font-extrabold ${roomy ? "shrink-0 leading-tight" : ""}`}>{r.name}</span>
              <span className="flex shrink-0 items-baseline justify-between gap-3">
                <span className="font-extrabold tracking-[-0.04em]" style={{ fontSize: roomy ? Math.min(76, h * 0.36) : 27, lineHeight: 1.1 }}>
                  {pct(r.n / total)}
                </span>
                <span className="text-[21px] font-medium">{count(r.n)}개</span>
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------

/** 24 hours around a dial, midnight on top. */
export function Clock({ report, tone }: FaceProps) {
  const { time } = report;
  const max = Math.max(1, ...time.byHour);
  const total = Math.max(1, time.byHour.reduce((a, b) => a + b, 0));
  const share = (from: number, to: number) => time.byHour.subarray(from, to).reduce((a, b) => a + b, 0) / total;
  const averages = WEEKDAY_LABELS.map((_, d) => (time.weekdayOccurrences[d] === 0 ? 0 : time.byWeekday[d] / time.weekdayOccurrences[d]));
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
            <path d={wedge(h, IN + Math.max(3, (v / max) * (OUT - IN)))} fill={h === time.busiestHour ? "#ffe14d" : "#a5acb4"} />
          </g>
        ))}
        {[0, 6, 12, 18].map((h) => {
          const a = ((h * 15 - 90) * Math.PI) / 180;
          return (
            <text key={h} x={C + (OUT + 15) * Math.cos(a)} y={C + (OUT + 15) * Math.sin(a) + 7} textAnchor="middle" fontSize="19" fill="#c3c8ce">
              {h}
            </text>
          );
        })}
        <text x={C} y={C - 16} textAnchor="middle" fontSize="20" fill="#c3c8ce">
          가장 많이 말한 시간
        </text>
        <text x={C} y={C + 32} textAnchor="middle" fontSize="42" fontWeight="800" letterSpacing="-1.5" fill="#ffe14d">
          {hourName(time.busiestHour)}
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
          items={[0, 6, 12, 18].map((h) => [`${h}~${h + 6}시`, pct(share(h, h + 6))])}
        />
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------

/** The room's extremes, set as large as they are. */
export function Records({ report, tone }: FaceProps) {
  const { time, moments: m, overview } = report;
  const year = dayIndexToParts(dayIndex(overview.firstTs)).year !== dayIndexToParts(dayIndex(overview.lastTs)).year;
  const rows: Array<[string, string, string]> = [];
  if (time.peakDay !== null) rows.push([`${count(time.peakDay.count)}개`, "하루 최다 메시지", dateOf(time.peakDay.day, year)]);
  if (m.busiestHour !== null) {
    rows.push([`${count(m.busiestHour.count)}개`, "한 시간 최다 메시지", `${dateOf(dayIndex(m.busiestHour.ts), year)} ${hourName(new Date(m.busiestHour.ts).getHours())}`]);
  }
  if (m.longestSession !== null) {
    const length = m.longestSession.to - m.longestSession.from;
    rows.push([`${count(m.longestSession.messages)}개`, "메시지가 가장 많은 대화", `${dateOf(dayIndex(m.longestSession.from), year)}, ${formatDuration(wholeMinutes(length))}`]);
  }
  if (time.longestStreak !== null) {
    rows.push([`${count(time.longestStreak.days)}일`, "연속으로 대화", `${dateOf(time.longestStreak.from, year)}부터`]);
  }
  if (m.monologue !== null && m.monologue.count > 2) rows.push([`${count(m.monologue.count)}개`, "혼자 이어 보낸 메시지", report.speakers[m.monologue.speaker]]);
  if (time.longestSilence !== null) rows.push([`${count(time.longestSilence.days)}일`, "가장 긴 침묵", `${dateOf(time.longestSilence.from, year)}부터`]);
  if (rows.length < 6 && m.longestMessage !== null) rows.push([`${count(m.longestMessage.length)}자`, "가장 긴 메시지", report.speakers[m.longestMessage.speaker]]);

  return (
    <>
      <Heading>최고 기록</Heading>
      <ul className="mt-7 flex flex-1 flex-col justify-between">
        {rows.slice(0, 6).map(([value, label, detail]) => (
          <li key={label} className="border-t-2 border-[#e2e5e9] pt-2.5">
            <div className="flex items-baseline justify-between gap-5">
              <span className="text-[23px] font-semibold">{label}</span>
              <span className={`truncate text-[19px] ${toneOf(tone).soft}`}>{detail}</span>
            </div>
            <p className="font-extrabold leading-[1.1] tracking-[-0.05em]" style={{ fontSize: fit(value, 55) }}>
              {value}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}

// ---------------------------------------------------------------------------

/** Crazes along the months they lasted. */
export function Buzz({ report, tone }: FaceProps) {
  const buzz = report.buzz!;
  const periods = buzz.periods!;
  const P = periods.keys.length;
  const all = [...buzz.current, ...buzz.past];
  const words = all.sort((a, b) => b.total - a.total).slice(0, 7);
  const lead = words[0];
  // A week belongs to the month most of it falls in, but not to one after the last message.
  const { days } = report.time;
  const midweek = (key: number) => Math.min(days[days.length - 1], Math.max(days[0], key + 3));
  const monthOf = (p: number) => (periods.unit === "month" ? (periods.keys[p] % 12) + 1 : dayIndexToParts(midweek(periods.keys[p])).month);
  const span = (from: number, to: number) => (monthOf(from) === monthOf(to) ? `${monthOf(from)}월` : `${monthOf(from)}월~${monthOf(to)}월`);

  return (
    <>
      <p className="text-[27px] font-semibold">가장 유행한 말</p>
      <p className="mt-1 whitespace-nowrap font-extrabold leading-[1.12] tracking-[-0.055em]" style={{ fontSize: fit(lead.word, 150) }}>
        {lead.word}
      </p>
      <p className="mt-3 text-[24px]">
        {count(lead.total)}번, 처음 쓴 사람 <strong className="font-extrabold">{report.speakers[lead.people[0].speaker]}</strong>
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
                  {span(w.since, w.until)}, {count(w.total)}번
                </span>
              </div>
              <div className="relative mt-1.5 h-5 rounded-full bg-[#f3cf2f]">
                <span className="absolute inset-y-0 rounded-[3px_10px_10px_10px] bg-now-ink" style={{ left: `${Math.min(from, 100 - width)}%`, width: `${width}%` }} />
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

// ---------------------------------------------------------------------------

/** The room's words by size, then what each person says and the others do not. */
export function WordsFace({ report, speakers, tone }: FaceProps) {
  const words = report.words!;
  const common = words.top;
  const max = common[0]?.count ?? 1;
  const sizeOf = (w: { word: string; count: number }) => Math.min(fit(w.word, 132, INNER - 70), 28 + 104 * (w.count / max) ** 0.9);
  const own = speakers
    .slice(0, 5)
    .map((s) => ({ s, words: (words.distinctive[s.index].length > 0 ? words.distinctive : words.topPerSpeaker)[s.index].slice(0, 3).map((w) => w.word) }))
    .filter((r) => r.words.length > 0);
  const space = 660 - own.length * 58;
  // Set line by line, so that the card ends on a whole line rather than half a word.
  const lines: Array<typeof common> = [];
  let taken = 0;
  let left = 0;
  for (const [i, w] of common.entries()) {
    const width = (1000 / fit(w.word, 1000, 1000)) * sizeOf(w) + (i < 5 ? 48 : 0) + 20;
    if (lines.length === 0 || width > left) {
      const height = sizeOf(w) * 1.2;
      if (taken + height > space) break;
      taken += height;
      left = INNER + 20;
      lines.push([]);
    }
    lines[lines.length - 1].push(w);
    left -= width;
  }
  return (
    <>
      <Heading>자주 쓴 단어</Heading>
      <div className="mt-5">
        {lines.map((line, l) => (
          <p key={l} className="flex items-baseline gap-5 whitespace-nowrap">
            {line.map((w) => (
              <span key={w.word} className="flex items-baseline gap-1.5">
                <span className="font-extrabold leading-[1.2] tracking-[-0.045em]" style={{ fontSize: sizeOf(w) }}>
                  {w.word}
                </span>
                {common.indexOf(w) < 5 && <span className={`text-[18px] ${toneOf(tone).soft}`}>{count(w.count)}</span>}
              </span>
            ))}
          </p>
        ))}
      </div>

      <p className="mb-4 mt-auto pt-6 text-[25px] font-extrabold tracking-[-0.02em]">그 사람이 유난히 자주 쓴 말</p>
      <ul className="space-y-3">
        {own.map(({ s, words: list }) => (
          <li key={s.index} className="flex items-center gap-3.5">
            <Face name={report.speakers[s.index]} color={s.color} size={46} />
            <p className={`min-w-0 truncate rounded-[5px_22px_22px_22px] px-5 py-2.5 text-[23px] font-bold ${toneOf(tone).inset}`}>{list.join(", ")}</p>
          </li>
        ))}
      </ul>
    </>
  );
}

// ---------------------------------------------------------------------------

/** Everyone laughs a line of exactly their own average length. */
export function Laughter({ report, speakers, tone }: FaceProps) {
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
      <p className="mt-6 font-extrabold leading-none tracking-[-0.055em] text-now" style={{ fontSize: fit(`${count(total)}자`, 118) }}>
        {count(total)}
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
                  메시지의 {pct(l.rate)}, 평균 {l.meanLength.toFixed(1)}자
                </span>
              </div>
              <p className="mt-1.5 w-fit rounded-[5px_24px_24px_24px] px-5 py-1 font-extrabold leading-[1.3] tracking-[-0.02em] text-white" style={{ background: s.color, fontSize: rows.length <= 3 ? Math.min(60, 420 / letters) : 32 }}>
                {"ㅋ".repeat(letters)}
              </p>
            </li>
          );
        })}
      </ul>

      <p className="flex shrink-0 gap-2 text-[23px]">
        <span className="shrink-0">한 번에 {count(laughter[longest].longest)}자, 가장 긴 웃음은</span>
        <strong className="truncate font-extrabold">{report.speakers[longest]}</strong>
      </p>
    </>
  );
}

// ---------------------------------------------------------------------------

/** Who answers whom, or for two people, how the two sides differ. */
export function Chemistry({ report, speakers, tone }: FaceProps) {
  const { network, replies, traits, moments } = report;
  if (speakers.length === 2) {
    const [a, b] = speakers;
    const rows: Array<[string, number, number, (v: number) => string]> = [
      ["먼저 시작한 대화", traits[a.index].openerRate, traits[b.index].openerRate, pct],
      ["마지막 말", traits[a.index].closerRate, traits[b.index].closerRate, pct],
      ["1분 안에 답장", traits[a.index].replyWithin1min, traits[b.index].replyWithin1min, pct],
      ["침묵을 깬 횟수", moments.icebreaks[a.index], moments.icebreaks[b.index], (v) => `${count(v)}번`],
      ["물음표", traits[a.index].questionRate, traits[b.index].questionRate, pct],
      ["평균 길이", traits[a.index].meanLength, traits[b.index].meanLength, (v) => `${v.toFixed(0)}자`],
    ];
    return (
      <>
        <Heading>둘의 차이</Heading>
        <div className="mt-6 flex items-center justify-between gap-4">
          {[a, b].map((s) => (
            <div key={s.index} className="flex min-w-0 items-center gap-3">
              <Face name={report.speakers[s.index]} color={s.color} />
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

  const pairs = network.pairs.filter((p) => p.mutual >= pairFloor(network) && Number.isFinite(p.oe)).slice(0, 5);
  const best = pairs[0];
  const color = (s: number) => seriesColor(report.slot[s]);
  const fastest = fastestReplier(report);
  if (best === undefined) return <Heading>케미</Heading>;
  const most = Math.max(...pairs.map((p) => p.oe));

  return (
    <>
      <Heading>최고의 케미</Heading>
      <div className="mt-8 flex items-center">
        <Face name={report.speakers[best.a]} color={color(best.a)} size={148} />
        <span className="-ml-6 rounded-[62px] bg-white p-1.5">
          <Face name={report.speakers[best.b]} color={color(best.b)} size={148} />
        </span>
      </div>
      <p className="mt-6 truncate text-[38px] font-extrabold tracking-[-0.03em]">
        {report.speakers[best.a]}, {report.speakers[best.b]}
      </p>
      <p className={`mt-2 text-[23px] leading-snug ${toneOf(tone).soft}`}>
        서로 {count(best.mutual)}번 답했고, 말수로 예상한 횟수의 {best.oe.toFixed(2)}배입니다
      </p>

      <ul className="flex flex-1 flex-col justify-evenly py-5">
        {pairs.slice(1).map((p) => (
          <li key={`${p.a}-${p.b}`}>
            <div className="flex items-baseline justify-between gap-4">
              <span className="truncate text-[24px] font-bold">
                {report.speakers[p.a]}, {report.speakers[p.b]}
              </span>
              <span className={`shrink-0 text-[20px] ${toneOf(tone).soft}`}>
                {p.oe.toFixed(2)}배, {count(p.mutual)}번
              </span>
            </div>
            <div className="mt-2 flex h-4 gap-1" style={{ width: `${(p.oe / most) * 100}%` }}>
              <span className="flex-1 rounded-[3px_4px_4px_8px]" style={{ background: color(p.a) }} />
              <span className="flex-1 rounded-[4px_8px_8px_4px]" style={{ background: color(p.b) }} />
            </div>
          </li>
        ))}
      </ul>

      {fastest !== null && (
        <p className="border-t-2 border-[#e2e5e9] pt-5 text-[23px] leading-snug">
          답장이 가장 빠른 사람은 <strong className="font-extrabold">{report.speakers[fastest]}</strong>, 1분 안에 답한 비율 {pct(traits[fastest].replyWithin1min)}
          {replies.medianResolvable && `, 중앙값 ${formatReplyTime(traits[fastest].replyMedian, replies.resolutionMs)}`}
        </p>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------

/** One title each first, then second ones until the card is full. */
function titlesFor(report: Report, limit: number): AwardedTitle[] {
  const first = titleEach(report, limit);
  return [...first, ...report.titles.filter((t) => !first.includes(t))].slice(0, limit);
}

export function Titles({ report, tone }: FaceProps) {
  const titles = titlesFor(report, 7);
  return (
    <>
      <Heading>칭호 수여식</Heading>
      <ul className="mt-7 flex flex-1 flex-col justify-between">
        {titlesByPerson(titles).map(({ speaker, titles: own }) => (
          <li key={speaker} className="flex items-start gap-4">
            <Face name={report.speakers[speaker]} color={seriesColor(report.slot[speaker])} size={58} />
            <div className="min-w-0">
              <p className={`truncate text-[19px] ${toneOf(tone).soft}`}>{report.speakers[speaker]}</p>
              {own.map((t, i) => (
                <p
                  key={t.id}
                  className={[
                    "flex w-fit max-w-full items-baseline gap-3 bg-white px-5 py-2.5 text-now-ink",
                    i === 0 ? "mt-1 rounded-[5px_24px_24px_24px]" : "mt-2 rounded-[24px]",
                  ].join(" ")}
                >
                  <strong className="shrink-0 text-[27px] font-extrabold tracking-[-0.02em]">{t.label}</strong>
                  <span className="truncate text-[18px] text-[#59616a]">
                    {t.caption} {t.value}
                  </span>
                </p>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

// ---------------------------------------------------------------------------

/** Everything on one picture, for whoever will only post one. */
export function Summary({ report, speakers, room, when, tone }: FaceProps) {
  const { overview, time, words, buzz, moments } = report;
  const total = overview.messages;
  const crazes = buzz === null ? [] : [...buzz.current, ...buzz.past].sort((a, b) => b.total - a.total).map((w) => w.word);
  const top = (words?.top ?? []).slice(0, 5).map((w) => w.word);
  const hot = crazes.slice(0, 4);
  const letters = words?.laughter.reduce((n, l) => n + l.letters, 0) ?? 0;
  const max = Math.max(1, ...time.byHour);
  const rest = total - speakers.reduce((n, s) => n + report.traits[s.index].messages, 0);

  return (
    <>
      <p className="shrink-0 truncate text-[36px] font-extrabold leading-tight tracking-[-0.04em]">{room}</p>
      <p className="mt-1 text-[20px]">{when}</p>

      <div className="mt-6 rounded-[6px_30px_30px_30px] bg-now-ink px-7 py-6 text-white">
        <p className="font-extrabold leading-none tracking-[-0.05em] text-now" style={{ fontSize: fit(`${count(total)}개`, 78, INNER - 56) }}>
          {count(total)}
          <span className="ml-1.5 text-[28px] tracking-normal text-white">개</span>
        </p>
        <div className="mt-5 flex h-7 gap-1">
          {speakers.map((s) => (
            <span key={s.index} className="rounded-md" style={{ flex: Math.max(report.traits[s.index].messages, total * 0.01), background: s.color }} />
          ))}
          {rest > 0 && <span className="rounded-md" style={{ flex: rest, background: "var(--c-s-other)" }} />}
        </div>
        <ul className="mt-3.5 grid grid-cols-2 gap-x-5 gap-y-1 text-[19px]">
          {speakers.slice(0, 4).map((s) => (
            <li key={s.index} className="flex min-w-0 items-center gap-2">
              <span className="size-3 shrink-0 rounded-[4px]" style={{ background: s.color }} />
              <span className="truncate">{report.speakers[s.index]}</span>
              <span className="shrink-0">{pct(report.traits[s.index].share)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-7">
        <Facts
          tone={tone}
          columns={3}
          items={[
            ["대화한 날", `${count(overview.activeDays)}일`],
            ["하루 최다", `${count(time.peakDay?.count ?? 0)}개`],
            ["연속 대화", `${count(time.longestStreak?.days ?? 0)}일`],
            ["ㅋ, ㅎ", `${count(letters)}자`],
            ["답장 중앙값", formatReplyTime(report.replies.overallMedian, report.replies.resolutionMs)],
            moments.calls.total > 0 ? ["통화", `${count(moments.calls.total)}번`] : ["사진", `${count(report.media.items.photo)}장`],
          ]}
        />
      </div>

      <div className="mt-7">
        <div className="flex items-end gap-1" style={{ height: 62 }}>
          {Array.from(time.byHour, (v, h) => (
            <span
              key={h}
              className="flex-1 rounded-[2px_5px_0_0]"
              style={{ height: `${Math.max(3, (v / max) * 100)}%`, background: h === time.busiestHour ? "#191c20" : "#c9a91c" }}
            />
          ))}
        </div>
        <p className="mt-2 text-[19px]">
          가장 많이 말한 시간 <strong className="font-extrabold">{hourName(time.busiestHour)}</strong>
        </p>
      </div>

      <dl className="mt-auto space-y-3 pt-4 text-[22px]">
        {(
          [
            ["유행어", hot],
            ["단어", top],
            ["칭호", titlesFor(report, 3).map((t) => `${report.speakers[t.speaker]} ${t.label}`)],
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

// ---------------------------------------------------------------------------

/** One person's own card, in their colour. */
export function Personal({ report, speaker }: { report: Report; speaker: SpeakerView }) {
  const s = speaker.index;
  const p = personOf(report, s);
  const t = report.traits[s];
  const m = report.moments;
  const laugh = report.words?.laughter[s];
  const max = Math.max(1, ...p.hours);
  const words = p.words.slice(0, 4);
  const habits = p.habits.slice(0, 3).map((h) => h.text);

  const lines: Array<[string, string]> = [];
  if (words.length > 0) lines.push(["단어", words.join(", ")]);
  if (habits.length > 0) lines.push(["입버릇", habits.join(", ")]);
  if (p.emoji.length > 0) lines.push(["이모지", p.emoji.slice(0, 5).map((e) => e.word).join(" ")]);
  if (p.partner !== null) lines.push(["답장 상대", `${report.speakers[p.partner.index]} ${count(p.partner.count)}번`]);

  return (
    <>
      <div className="-mx-11 -mt-12 shrink-0 px-11 pb-7 pt-11 text-white" style={{ background: speaker.color }}>
        <div className="flex items-baseline justify-between gap-5">
          <p className="truncate font-extrabold leading-[1.15] tracking-[-0.045em]" style={{ fontSize: fit(report.speakers[s], 62, INNER - 130) }}>
            {report.speakers[s]}
          </p>
          <p className="shrink-0 text-[24px] font-semibold">
            {report.overview.speakers}명 중 {p.rank}위
          </p>
        </div>
        <p className="mt-3 font-extrabold leading-none tracking-[-0.055em]" style={{ fontSize: fit(`${count(t.messages)}개`, 88) }}>
          {count(t.messages)}
          <span className="ml-1.5 text-[32px] tracking-normal">개</span>
        </p>
        <p className="mt-2.5 text-[22px]">전체 메시지의 {pct(t.share, 1)}</p>
      </div>

      {p.titles.length > 0 && (
        // One row of whole titles; those that do not fit wrap out of sight.
        <ul className="mt-6 flex h-[48px] shrink-0 flex-wrap gap-x-2 gap-y-4 overflow-hidden">
          {p.titles.slice(0, 6).map((x) => (
            <li key={x.id} className="rounded-[4px_18px_18px_18px] bg-now px-4 py-2 text-[21px] font-extrabold tracking-[-0.02em]">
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
            ["말한 날", `${count(m.attendance[s].days)}일`],
            ["연속", `${count(m.attendance[s].streak?.days ?? 0)}일`],
            ["하루의 주인공", `${count(m.dayTops[s])}일`],
            ["ㅋ, ㅎ", `${count(laugh?.letters ?? 0)}자`],
            ["평균 길이", `${t.meanLength.toFixed(1)}자`],
            ["1분 내 답장", pct(t.replyWithin1min)],
          ]}
        />
      </div>

      <div className="mt-6">
        <div className="flex items-end gap-1" style={{ height: 60 }}>
          {Array.from(p.hours, (v, h) => (
            <span key={h} className="flex-1 rounded-[2px_5px_0_0]" style={{ height: `${Math.max(3, (v / max) * 100)}%`, background: h === p.peakHour ? speaker.color : "#c3c8ce" }} />
          ))}
        </div>
        <p className="mt-2 text-[19px] text-[#59616a]">
          가장 많이 말한 시간 <strong className="font-extrabold text-now-ink">{hourName(p.peakHour)}</strong>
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
