import { Kind, messageText, NO_SPEAKER } from "../parser";
import type { BuzzReport } from "./buzz";
import { dayIndex, dayIndexToTs, monthIndexToParts } from "./dates";
import { medianSorted } from "./stats";
import type { TimeReport } from "./time";
import { lowerBound, type View } from "./view";
import { foldCounts, logOdds } from "./words";

/** The room's history as a list of dated events, oldest first. */
export type ChronicleEvent = { day: number } & (
  | { kind: "first"; speaker: number }
  | { kind: "busy"; messages: number; ratio: number; words: string[] }
  | { kind: "buzz"; word: string; speaker: number; unit: "week" | "month" }
  | { kind: "resumed"; speaker: number; days: number }
  | { kind: "member"; action: MemberAction; names: string[] }
);

export type MemberAction = "joined" | "left" | "removed";

const BUSY_SHOWN = 8;
const BUSY_RATIO = 3;
const BUSY_LEAST = 30;
/** Spikes closer than this are one event. */
const BUSY_APART = 5;
/** Days with talk on either side that say what is usual around then. */
const AROUND = 15;
const BUZZ_SHOWN = 8;
const SILENCES_SHOWN = 4;
const SILENCE_LEAST = 7;
const MEMBERS_SHOWN = 24;

/** Who a member line is about, and what became of them. Null for any other line. */
export function memberEvent(text: string): { action: MemberAction; names: string[] } | null {
  const t = text.trim();
  const list = (names: string) =>
    names
      .split(/,\s*|\s+and\s+/)
      .map((n) => n.trim())
      .filter((n) => n !== "");

  const korean = /^(.+?)님(?:이|께서) (?:(들어왔습니다|나갔습니다)|(.+)님을 (초대|내보냈))/.exec(t);
  if (korean !== null) {
    if (korean[2] !== undefined) return { action: korean[2].startsWith("들") ? "joined" : "left", names: [korean[1]] };
    const names = korean[3].split(/님(?:,\s*|과 |와 )/).map((n) => n.trim());
    return { action: korean[4] === "초대" ? "joined" : "removed", names };
  }
  const invited = /^.+?\s+invited\s+(.+?)\s*\.?$/.exec(t);
  if (invited !== null) return { action: "joined", names: list(invited[1]) };
  const own = /^(.+?)\s+(?:(?:has\s+)?(joined|entered|left)\b|((?:was|has been)\s+removed)\b)/.exec(t);
  if (own === null) return null;
  return { action: own[3] !== undefined ? "removed" : own[2] === "left" ? "left" : "joined", names: [own[1]] };
}

export function analyzeChronicle(
  view: View,
  parts: { time: TimeReport; buzz: BuzzReport | null },
  excluded: ReadonlySet<number>,
  tokenizer: { nouns(text: string, i: number): readonly string[] } | null,
): ChronicleEvent[] {
  const { idx, corpus } = view;
  if (idx.length === 0) return [];
  const { time, buzz } = parts;
  const out: ChronicleEvent[] = [{ kind: "first", day: dayIndex(corpus.ts[idx[0]]), speaker: corpus.speaker[idx[0]] }];

  // ---- days far busier than the ones around them ----
  const busy = busyDays(time);
  const words = tokenizer === null ? new Map<number, string[]>() : wordsOfDays(view, new Set(busy.map((b) => b.day)), tokenizer);
  for (const b of busy) out.push({ kind: "busy", ...b, words: words.get(b.day) ?? [] });

  // ---- crazes, dated by the message that began each one's run ----
  const { periods } = buzz ?? { periods: null };
  if (buzz !== null && periods !== null) {
    const strongest = [...buzz.current, ...buzz.past].sort((a, b) => b.score - a.score).slice(0, BUZZ_SHOWN);
    for (const w of strongest) {
      const key = periods.keys[w.since];
      const parts = monthIndexToParts(key);
      const start = periods.unit === "week" ? key : dayIndex(new Date(parts.year, parts.month - 1, 1).getTime());
      // `people` is in the order they picked it up.
      const keenest = w.people.reduce((a, b) => (b.count > a.count ? b : a));
      out.push({ kind: "buzz", day: Math.max(start, time.days[0]), word: w.word, speaker: keenest.speaker, unit: periods.unit });
    }
  }

  // ---- the end of each long silence ----
  const silences: Array<{ days: number; day: number }> = [];
  for (let d = 0, quiet = 0; d < time.days.length; d++) {
    if (time.dailyTotal[d] === 0) quiet++;
    else {
      if (quiet >= SILENCE_LEAST) silences.push({ days: quiet, day: time.days[d] });
      quiet = 0;
    }
  }
  silences.sort((a, b) => b.days - a.days);
  for (const { days, day } of silences.slice(0, SILENCES_SHOWN)) {
    const at = firstOf(view, dayIndexToTs(day));
    out.push({ kind: "resumed", day, days, speaker: corpus.speaker[idx[at]] });
  }

  out.push(...memberEvents(view, excluded));
  // Stable, so a day keeps the order above; the first message always leads.
  return out.sort((a, b) => a.day - b.day);
}

/** Offset into `view.idx` of the first message at or after `ts`. */
function firstOf({ idx, corpus }: View, ts: number): number {
  const i = lowerBound(corpus.ts, corpus.n, ts);
  let lo = 0;
  let hi = idx.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (idx[mid] < i) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function busyDays(time: TimeReport): Array<{ day: number; messages: number; ratio: number }> {
  const active = time.days.map((day, d) => ({ day, messages: time.dailyTotal[d] })).filter((d) => d.messages > 0);
  const spikes: Array<{ day: number; messages: number; ratio: number }> = [];
  active.forEach(({ day, messages }, k) => {
    if (messages < BUSY_LEAST) return;
    const around = [...active.slice(Math.max(0, k - AROUND), k), ...active.slice(k + 1, k + 1 + AROUND)].map((d) => d.messages);
    if (around.length < AROUND / 2) return;
    const ratio = messages / medianSorted(around.sort((a, b) => a - b));
    if (ratio >= BUSY_RATIO) spikes.push({ day, messages, ratio });
  });

  // Large and unusual both count: a tenfold day of 30 is not the day people recall.
  const weight = (s: { messages: number; ratio: number }) => s.messages * Math.log(s.ratio);
  const kept: typeof spikes = [];
  for (const s of spikes.sort((a, b) => weight(b) - weight(a))) {
    if (kept.length === BUSY_SHOWN) break;
    if (kept.every((k) => Math.abs(k.day - s.day) >= BUSY_APART)) kept.push(s);
  }
  return kept;
}

/** What each of these days talked about that the rest of the room's time did not. */
function wordsOfDays(
  view: View,
  days: ReadonlySet<number>,
  tokenizer: { nouns(text: string, i: number): readonly string[] },
): Map<number, string[]> {
  const { idx, corpus } = view;
  const all = new Map<string, number>();
  const byDay = new Map<number, Map<string, number>>();
  let day = -1;
  let end = Number.NEGATIVE_INFINITY;
  let mine: Map<string, number> | undefined;
  for (const i of idx) {
    if (corpus.kind[i] !== Kind.Text) continue;
    if (corpus.ts[i] >= end) {
      day = dayIndex(corpus.ts[i]);
      end = dayIndexToTs(day + 1);
      mine = days.has(day) ? new Map() : undefined;
      if (mine !== undefined) byDay.set(day, mine);
    }
    for (const noun of tokenizer.nouns(messageText(corpus, i), i)) {
      all.set(noun, (all.get(noun) ?? 0) + 1);
      mine?.set(noun, (mine.get(noun) ?? 0) + 1);
    }
  }

  const { counts: overall, display } = foldCounts(all);
  const total = [...overall.values()].reduce((a, b) => a + b, 0);
  return new Map(
    [...byDay].map(([d, raw]) => {
      const counts = foldCounts(raw).counts;
      const said = [...counts.values()].reduce((a, b) => a + b, 0);
      const words = [...counts]
        .filter(([, n]) => n >= 3)
        .map(([key, n]) => ({ word: display.get(key) ?? key, z: logOdds(n, said, overall.get(key) ?? n, total) }))
        .filter((w) => w.z >= 2)
        .sort((a, b) => b.z - a.z)
        .slice(0, 3)
        .map((w) => w.word);
      return [d, words];
    }),
  );
}

/**
 * Arrivals and departures of people who took part. An open chat has thousands
 * who never said a word, and a list of them is nobody's history.
 */
function memberEvents(view: View, excluded: ReadonlySet<number>): ChronicleEvent[] {
  const { corpus, range, idx } = view;
  const spoke = new Map<string, number>();
  for (const i of idx) {
    const name = corpus.speakers[corpus.speaker[i]];
    spoke.set(name, (spoke.get(name) ?? 0) + 1);
  }

  const days = new Map<string, { day: number; action: MemberAction; names: Set<string> }>();
  for (let i = lowerBound(corpus.ts, corpus.n, range.from); i < corpus.n && corpus.ts[i] <= range.to; i++) {
    if (corpus.kind[i] !== Kind.SystemMember) continue;
    if (corpus.speaker[i] !== NO_SPEAKER && excluded.has(corpus.speaker[i])) continue;
    const event = memberEvent(messageText(corpus, i));
    const names = event?.names.filter((n) => spoke.has(n)) ?? [];
    if (event === null || names.length === 0) continue;
    const day = dayIndex(corpus.ts[i]);
    const key = `${day} ${event.action}`;
    let same = days.get(key);
    if (same === undefined) days.set(key, (same = { day, action: event.action, names: new Set() }));
    for (const n of names) same.names.add(n);
  }

  const heard = (names: Iterable<string>) => [...names].reduce((n, name) => n + (spoke.get(name) ?? 0), 0);
  return [...days.values()]
    .sort((a, b) => heard(b.names) - heard(a.names))
    .slice(0, MEMBERS_SHOWN)
    .map(({ day, action, names }) => ({ kind: "member", day, action, names: [...names] }));
}
