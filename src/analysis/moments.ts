import { isMedia, Kind, messageText } from "../parser";
import { DayCursor } from "./dates";
import { REPLY_CAP_MS, SESSION_GAP_MS, type Sessions } from "./sessions";
import type { View } from "./view";

/**
 * The room's record book: single moments worth naming, and the small habits
 * that only show up when days and conversations are looked at one by one.
 *
 * Nothing here reads a word's meaning, so none of it needs the analyser.
 */

export interface Quote {
  speaker: number;
  ts: number;
  text: string;
}

export interface Stretch {
  days: number;
  /** day indices, inclusive */
  from: number;
  to: number;
}

export interface Attendance {
  /** days with at least one message */
  days: number;
  streak: Stretch | null;
  /** longest run of days without a word between two messages of theirs */
  absence: Stretch | null;
}

export interface Echo {
  text: string;
  /** how many different people said it in a row */
  people: number;
  ts: number;
}

export interface EchoReport {
  chains: number;
  longest: Echo | null;
  top: Array<{ text: string; count: number }>;
  /** speaker → chains they set off */
  started: Uint32Array;
  /** speaker → chains they joined */
  joined: Uint32Array;
}

export interface CallReport {
  /** speaker → calls they placed */
  placed: Uint32Array;
  total: number;
  missed: number;
  /** from the lines that state a duration; 0 when the export has none */
  totalMs: number;
  longestMs: number;
}

export interface Phrase {
  text: string;
  count: number;
}

export interface MomentReport {
  first: Quote | null;
  longestMessage: (Quote & { length: number }) | null;
  /** most messages in a row by one person with nobody answering */
  monologue: { speaker: number; ts: number; count: number } | null;
  longestSession: { from: number; to: number; messages: number; people: number; opener: number } | null;
  /** the single clock hour with the most messages */
  busiestHour: { ts: number; count: number } | null;
  /** the 1,000th, 10,000th … message */
  milestones: Array<{ n: number; speaker: number; ts: number }>;

  attendance: Attendance[];
  /** speaker → days on which they said more than anyone else */
  dayTops: Uint32Array;
  /** speaker → days they spoke first / last, a day running from 5시 to 5시 */
  dayFirsts: Uint32Array;
  dayLasts: Uint32Array;
  /** speaker → nights they were still talking between 2시 and 5시 */
  lateNights: Uint32Array;

  /** speaker → times they spoke first after more than a day of silence */
  icebreaks: Uint32Array;
  /** speaker → times they wrote again after ten minutes without an answer */
  nudges: Uint32Array;
  /** speaker → conversations that ended on their question */
  unanswered: Uint32Array;

  echoes: EchoReport;
  /** speaker → whole messages they keep sending, most characteristic first */
  habits: Phrase[][];
  /** times others called each person with @ */
  mentioned: Uint32Array;
  mentionTotal: number;
  calls: CallReport;
}

const HOUR_MS = 3_600_000;
/** Nobody's night ends at midnight. */
const DAY_STARTS_MS = 5 * HOUR_MS;
const ICEBREAK_MS = 24 * HOUR_MS;
const NUDGE_MS = 10 * 60_000;
const ECHO_GAP_MS = 3 * 60_000;
const QUOTE_LENGTH = 140;
const HABIT_MIN = 5;
const HABITS_SHOWN = 6;

/** Laughing, crying and punctuation: said by everyone, so repeating it is no echo. */
const NOISE_ONLY = /^[ㅋㅎㅠㅜㅡ\s.,!?~^;:'"-]*$/;
const EDGE_NOISE = /^[ㅋㅎㅠㅜ\s.,!?~^;]+|[ㅋㅎㅠㅜ\s.,!?~^;]+$/g;
/** A held-down key is not writing: ㅋ typed 168 times counts as two. */
const HELD_KEY = /(.)\1{2,}/gu;
/** What KakaoTalk's own anonymiser leaves behind. */
const ANONYMISED = /#@[^#]*#/;
const CALL = /^(?:보이스톡|페이스톡|그룹콜|라이브톡)|^Let's (?:Voice|Face)Talk/;
const CALL_ENDED = /종료|부재중|취소|거절/;
const CALL_MISSED = /부재중|취소|거절/;
const CALL_LENGTH = /(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/;

function quoteOf(text: string): string {
  const clean = text.trim().replace(/\s+/g, " ");
  return clean.length > QUOTE_LENGTH ? `${clean.slice(0, QUOTE_LENGTH)}…` : clean;
}

const longer = (a: Stretch | null, b: Stretch): Stretch => (a === null || b.days > a.days ? b : a);

/** 1,000 · 5,000 · 10,000 · 50,000 … as far as the room got. */
function milestonesUpTo(total: number): number[] {
  const out: number[] = [];
  for (let p = 1000; p <= total; p *= 10) {
    out.push(p);
    if (p * 5 <= total) out.push(p * 5);
  }
  return out;
}

export function analyzeMoments(view: View, sessions: Sessions, speakerCount: number): MomentReport {
  const { idx, corpus } = view;
  const S = speakerCount;
  const N = idx.length;
  const counter = () => new Uint32Array(S);

  let first: MomentReport["first"] = null;
  let longestMessage: MomentReport["longestMessage"] = null;
  let monologue: MomentReport["monologue"] = null;
  let busiestHour: MomentReport["busiestHour"] = null;

  const messages = counter();
  const icebreaks = counter();
  const nudges = counter();
  const unanswered = counter();
  const lateNights = counter();
  const lastLateNight = new Int32Array(S).fill(-1);

  // ---- whole-message habits ----
  const said: Array<Map<string, number>> = Array.from({ length: S }, () => new Map());
  const saidByAll = new Map<string, number>();

  // ---- echoes ----
  const echoStarted = counter();
  const echoJoined = counter();
  const echoTexts = new Map<string, number>();
  let longestEcho: Echo | null = null;
  let chains = 0;
  let chain: { text: string; people: number[]; ts: number; last: number } | null = null;
  const endChain = () => {
    if (chain !== null && chain.people.length >= 2) {
      chains++;
      echoStarted[chain.people[0]]++;
      for (const s of chain.people.slice(1)) echoJoined[s]++;
      echoTexts.set(chain.text, (echoTexts.get(chain.text) ?? 0) + 1);
      if (longestEcho === null || chain.people.length > longestEcho.people) {
        longestEcho = { text: quoteOf(chain.text), people: chain.people.length, ts: chain.ts };
      }
    }
    chain = null;
  };

  // ---- mentions: the longest name first, so 김서 does not claim 김서연 ----
  const names = corpus.speakers
    .map((name, s) => ({ tag: `@${name}`, s }))
    .filter((n) => n.tag.length > 1)
    .sort((a, b) => b.tag.length - a.tag.length);
  const mentioned = counter();
  let mentionTotal = 0;

  const calls: CallReport = { placed: counter(), total: 0, missed: 0, totalMs: 0, longestMs: 0 };

  // ---- days, by the calendar and from 5시 to 5시 ----
  const cursor = new DayCursor();
  const wakingCursor = new DayCursor();
  const dayTops = counter();
  const dayFirsts = counter();
  const dayLasts = counter();
  const today = counter();
  const attendance: Attendance[] = Array.from({ length: S }, () => ({ days: 0, streak: null, absence: null }));
  const lastDay = new Int32Array(S).fill(-1);
  const runStart = new Int32Array(S);
  let day = -1;
  let waking = -1;

  const closeDay = () => {
    let best = -1;
    let tied = false;
    for (let s = 0; s < S; s++) {
      if (today[s] === 0) continue;
      if (best < 0 || today[s] > today[best]) {
        best = s;
        tied = false;
      } else if (today[s] === today[best]) tied = true;
    }
    if (best >= 0 && !tied) dayTops[best]++;
    today.fill(0);
  };

  let run = 0;
  let runFrom = 0;
  let hourStart = Number.NaN;
  let hourCount = 0;

  for (let k = 0; k < N; k++) {
    const i = idx[k];
    const s = corpus.speaker[i];
    const ts = corpus.ts[i];
    const kind = corpus.kind[i];
    const prev = k === 0 ? -1 : corpus.speaker[idx[k - 1]];
    const gap = k === 0 ? 0 : ts - corpus.ts[idx[k - 1]];
    messages[s]++;

    // ---- calendar day ----
    const d = cursor.dayIndex(ts);
    if (d !== day) {
      closeDay();
      day = d;
    }
    today[s]++;
    if (lastDay[s] !== d) {
      const mine = attendance[s];
      mine.days++;
      if (lastDay[s] < 0) runStart[s] = d;
      else if (d - lastDay[s] > 1) {
        mine.absence = longer(mine.absence, { days: d - lastDay[s] - 1, from: lastDay[s] + 1, to: d - 1 });
        runStart[s] = d;
      }
      mine.streak = longer(mine.streak, { days: d - runStart[s] + 1, from: runStart[s], to: d });
      lastDay[s] = d;
    }

    // ---- waking day ----
    const w = wakingCursor.dayIndex(ts - DAY_STARTS_MS);
    if (w !== waking) {
      dayFirsts[s]++;
      if (prev >= 0) dayLasts[prev]++;
      waking = w;
    }
    const hour = new Date(ts).getHours();
    if (hour >= 2 && hour < 5 && lastLateNight[s] !== w) {
      lateNights[s]++;
      lastLateNight[s] = w;
    }

    // ---- the busiest clock hour ----
    const h = d * 24 + hour;
    hourCount = h === hourStart ? hourCount + 1 : 1;
    hourStart = h;
    if (busiestHour === null || hourCount > busiestHour.count) busiestHour = { ts, count: hourCount };

    // ---- who keeps it going ----
    if (gap > ICEBREAK_MS) icebreaks[s]++;
    if (s === prev && gap >= NUDGE_MS && gap <= REPLY_CAP_MS) nudges[s]++;
    if (s === prev && gap <= SESSION_GAP_MS) run++;
    else {
      run = 1;
      runFrom = ts;
    }
    if (monologue === null || run > monologue.count) monologue = { speaker: s, ts: runFrom, count: run };

    if (kind === Kind.Voice) {
      const line = messageText(corpus, i).trim();
      if (CALL.test(line)) {
        const length = CALL_LENGTH.exec(line);
        if (length !== null) {
          const ms = (Number(length[1] ?? 0) * 3600 + Number(length[2]) * 60 + Number(length[3])) * 1000;
          calls.totalMs += ms;
          calls.longestMs = Math.max(calls.longestMs, ms);
        }
        if (CALL_MISSED.test(line)) calls.missed++;
        // A line with a length on it is the end of a call already counted.
        else if (!CALL_ENDED.test(line) && length === null) {
          calls.placed[s]++;
          calls.total++;
        }
      }
    }

    if (isMedia(kind) || kind === Kind.Link) {
      endChain();
      continue;
    }

    // ---- words, taken whole ----
    const text = messageText(corpus, i).trim();
    if (first === null && text !== "") first = { speaker: s, ts, text: quoteOf(text) };
    if (longestMessage === null || text.length > longestMessage.length) {
      const length = text.replace(HELD_KEY, "$1$1").length;
      if (longestMessage === null || length > longestMessage.length) longestMessage = { speaker: s, ts, text, length };
    }

    if (text.includes("@")) {
      let rest = text;
      for (const { tag, s: to } of names) {
        if (!rest.includes(tag)) continue;
        rest = rest.replaceAll(tag, " ");
        if (to === s) continue;
        mentioned[to]++;
        mentionTotal++;
      }
    }

    const quiet = NOISE_ONLY.test(text) || ANONYMISED.test(text);
    if (quiet) endChain();
    else if (chain !== null && chain.text === text && ts - chain.last <= ECHO_GAP_MS) {
      if (!chain.people.includes(s)) chain.people.push(s);
      chain.last = ts;
    } else {
      endChain();
      chain = { text, people: [s], ts, last: ts };
    }

    if (!quiet && text.length <= 24) {
      const phrase = text.replace(EDGE_NOISE, "").replace(/\s+/g, " ");
      if (phrase.length >= 2) {
        said[s].set(phrase, (said[s].get(phrase) ?? 0) + 1);
        saidByAll.set(phrase, (saidByAll.get(phrase) ?? 0) + 1);
      }
    }
  }
  endChain();
  closeDay();
  if (N > 0) dayLasts[corpus.speaker[idx[N - 1]]]++;
  if (longestMessage !== null) longestMessage = { ...longestMessage, text: quoteOf(longestMessage.text) };

  // ---- conversations ----
  let longestSession: MomentReport["longestSession"] = null;
  for (let c = 0; c < sessions.count; c++) {
    const from = sessions.start[c];
    const to = sessions.start[c + 1] - 1;
    const last = idx[to];
    // Half an hour ends a conversation, but an answer may take three. The last
    // question of all counts only when the range goes on that long after it.
    const next = to + 1 < N ? idx[to + 1] : -1;
    const waited = (next < 0 ? view.range.to : corpus.ts[next]) - corpus.ts[last];
    const answered = waited <= REPLY_CAP_MS && (next < 0 || corpus.speaker[next] !== corpus.speaker[last]);
    const spoken = !isMedia(corpus.kind[last]) && corpus.kind[last] !== Kind.Link;
    if (!answered && spoken && /[?？][ㅋㅎㅠㅜ\s]*$/.test(messageText(corpus, last))) unanswered[corpus.speaker[last]]++;
    const count = to - from + 1;
    if (longestSession !== null && count <= longestSession.messages) continue;
    longestSession = { from: corpus.ts[idx[from]], to: corpus.ts[last], messages: count, people: 0, opener: corpus.speaker[idx[from]] };
  }
  if (longestSession !== null) {
    const people = new Set<number>();
    for (const i of idx) if (corpus.ts[i] >= longestSession.from && corpus.ts[i] <= longestSession.to) people.add(corpus.speaker[i]);
    longestSession.people = people.size;
  }

  // A phrase everybody uses says little about one person, so a count is worth
  // up to three times as much when it is mostly theirs.
  const habits = said.map((mine, s) => {
    const share = N === 0 ? 0 : messages[s] / N;
    return [...mine]
      .filter(([, n]) => n >= HABIT_MIN)
      .map(([text, count]) => ({ text, count, score: count * Math.min(3, count / saidByAll.get(text)! / share) }))
      .sort((a, b) => b.score - a.score || b.count - a.count)
      .slice(0, HABITS_SHOWN)
      .map(({ text, count }) => ({ text, count }));
  });

  return {
    first,
    longestMessage,
    monologue,
    longestSession,
    busiestHour,
    milestones: milestonesUpTo(N).map((n) => ({ n, speaker: corpus.speaker[idx[n - 1]], ts: corpus.ts[idx[n - 1]] })),
    attendance,
    dayTops,
    dayFirsts,
    dayLasts,
    lateNights,
    icebreaks,
    nudges,
    unanswered,
    echoes: {
      chains,
      longest: longestEcho,
      top: [...echoTexts]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([text, count]) => ({ text: quoteOf(text), count })),
      started: echoStarted,
      joined: echoJoined,
    },
    habits,
    mentioned,
    mentionTotal,
    calls,
  };
}
