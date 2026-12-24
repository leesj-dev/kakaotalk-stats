import { answersOf, type AwardedTitle, type Report } from "../analysis";

/** Everything the report knows about one person, gathered from its corners. */
export interface Person {
  index: number;
  rank: number;
  hours: Uint32Array;
  peakHour: number;
  /** what they say and the others do not; their commonest words when too little sets them apart */
  words: string[];
  habits: Array<{ text: string; count: number }>;
  emoji: Array<{ word: string; count: number }>;
  /** whom they answer most, in rooms of three or more */
  partner: { index: number; count: number } | null;
  titles: Report["titles"];
}

export function personOf(report: Report, index: number): Person {
  const { time, words, moments, network, traits } = report;
  const S = report.speakers.length;
  const hours = Uint32Array.from({ length: 24 }, (_, h) => time.byHourBySpeaker[h * S + index]);

  const own = words?.distinctive[index] ?? [];
  const common = words?.topPerSpeaker[index] ?? [];

  const others = report.order.filter((s) => s !== index && traits[s].messages > 0);
  let partner: Person["partner"] = null;
  if (others.length >= 2) {
    for (const s of others) {
      const n = answersOf(network, s, index);
      if (n > (partner?.count ?? 0)) partner = { index: s, count: n };
    }
  }

  return {
    index,
    rank: 1 + traits.filter((t) => t.messages > traits[index].messages).length,
    hours,
    peakHour: hours.indexOf(Math.max(...hours)),
    words: (own.length >= 3 ? own : common).slice(0, 6).map((w) => w.word),
    habits: moments.habits[index],
    emoji: words?.emojiPerSpeaker[index] ?? [],
    partner,
    titles: report.titles.filter((t) => t.speaker === index),
  };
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
