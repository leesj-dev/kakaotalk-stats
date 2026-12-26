import { answersOf, type AwardedTitle, type Report } from "../analysis";
import { formatCount } from "../format";

/** Everything the report knows about one person, gathered from its corners. */
interface Person {
  rank: number;
  hours: Uint32Array;
  peakHour: number;
  /** what they say and the others do not; their commonest words when too little sets them apart */
  words: string[];
  habits: Array<{ text: string; count: number }>;
  emoji: Array<{ word: string; count: number }>;
  /** whom they answer most, in rooms of three or more */
  partner: { index: number; count: number } | null;
  titles: AwardedTitle[];
}

export function personOf(report: Report, index: number): Person {
  const { time, words, moments, network, traits } = report;
  const S = report.speakers.length;
  const hours = Uint32Array.from({ length: 24 }, (_, h) => time.byHourBySpeaker[h * S + index]);

  const own = words?.distinctive[index] ?? [];
  const common = words?.topBySpeaker[index] ?? [];

  const others = report.order.filter((s) => s !== index && traits[s].messages > 0);
  let partner: Person["partner"] = null;
  if (others.length >= 2) {
    for (const s of others) {
      const n = answersOf(network, s, index);
      if (n > (partner?.count ?? 0)) partner = { index: s, count: n };
    }
  }

  return {
    rank: 1 + traits.filter((t) => t.messages > traits[index].messages).length,
    hours,
    peakHour: hours.indexOf(Math.max(...hours)),
    words: (own.length >= 3 ? own : common).slice(0, 6).map((w) => w.word),
    habits: moments.habits[index],
    emoji: words?.emojiBySpeaker[index] ?? [],
    partner,
    titles: report.titles.filter((t) => t.speaker === index),
  };
}

/** The lines of a profile that have something to say, with at most so many words and habits. */
export function profileLines(
  report: Report,
  p: Person,
  limit: { words: number; habits: number },
): Array<[string, string]> {
  const lines: Array<[string, string]> = [
    ["단어", p.words.slice(0, limit.words).join(", ")],
    [
      "입버릇",
      p.habits
        .slice(0, limit.habits)
        .map((h) => h.text)
        .join(", "),
    ],
    [
      "이모지",
      p.emoji
        .slice(0, 5)
        .map((e) => e.word)
        .join(" "),
    ],
    ["답장 상대", p.partner === null ? "" : `${report.speakers[p.partner.index]} ${formatCount(p.partner.count)}번`],
  ];
  return lines.filter(([, value]) => value !== "");
}

/** One title per person, so a short list still names everybody it can. */
export function titleEach(report: Report, limit: number): AwardedTitle[] {
  const seen = new Set<number>();
  const out: AwardedTitle[] = [];
  for (const t of report.titles) {
    if (seen.has(t.speaker) || out.length === limit) continue;
    seen.add(t.speaker);
    out.push(t);
  }
  return out;
}

/** One title each first, then second ones until the card is full. */
export function titlesUpTo(report: Report, limit: number): AwardedTitle[] {
  const first = titleEach(report, limit);
  return [...first, ...report.titles.filter((t) => !first.includes(t))].slice(0, limit);
}

/** Titles gathered under whoever holds them, people in the order they first come up. */
export function titlesByPerson(titles: AwardedTitle[]): Array<{ speaker: number; titles: AwardedTitle[] }> {
  const held = new Map<number, AwardedTitle[]>();
  for (const t of titles) {
    const own = held.get(t.speaker);
    if (own === undefined) held.set(t.speaker, [t]);
    else own.push(t);
  }
  return [...held].map(([speaker, own]) => ({ speaker, titles: own }));
}
