/** Shared pieces of the export formats. */

import type { RawMessage } from "../types";

/**
 * Apple's date formatter separates the time from AM/PM with U+202F, a NARROW
 * NO-BREAK SPACE — not the ordinary space it looks like. An anchor written with
 * a plain ` ` matches nothing in an English iOS export. Korean exports have been
 * seen with U+00A0 in the same role, so both are accepted everywhere.
 */
export const SP = "[ \\u00A0\\u202F\\u2007]";

/** `Tuesday, August 2, 2022` — the English day separator, no dashes. */
export const DAY_SEPARATOR_EN =
  /^(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day, (January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2}), (\d{4})\s*$/;

/** `Date Saved : Aug 2, 2026 at 6:37 PM` */
export const SAVED_AT_EN = /^Date Saved\s*:\s*(.+?)\s*$/;

/** What follows the name in an English member event. An invitation of `me` is someone talking. */
const EVENT_EN = String.raw`(?:invited\s+(?!(?:me|us|you|him|her|them|my|our|your|his|their|the|a|an|everyone|everybody|someone|people)\b)(?!.*\bto\s+(?!(?:the|this)\s+(?:group\s+)?chat)).+?|(?:has\s+)?(?:joined|left|entered)(?:\s+(?:the|this)\s+(?:group\s+)?chat(?:\s*room)?)?|(?:was|has been)\s+removed(?:\s+from\s.+)?)\s*\.?`;

/**
 * English member events. Kept separate from the Korean pattern because the two
 * share no vocabulary, and both have to work on the same file — a chat can be
 * exported in English while the participants have Korean names.
 */
export const MEMBER_EVENT_EN = new RegExp(`^\\S.{0,60}?\\s+${EVENT_EN}$`);

/** Said in full, so it cannot be the second line of somebody's message. */
export const CHATROOM_EVENT_EN = /^(?!I\s).{1,60}? (?:has )?(?:joined|left|entered) (?:the|this) (?:group )?chat ?room\.$/;

/**
 * Lines the app writes with no timestamp and no author at all. In an English
 * iOS export a deleted message loses its entire header and appears as this bare
 * sentence, so a line-oriented scanner would otherwise weld it onto whatever
 * message came before it. A Windows export does the same, and words it
 * `메시지가 삭제되었습니다.`
 */
export const BARE_SYSTEM_LINE =
  /^(?:The message has been deleted\.|삭제된 메시지입니다\.|메시지가 삭제되었습니다\.)\s*$/;

/** `--------------- Monday, May 29, 2023 ---------------` in an English PC export. */
export const DASHED_DAY_EN =
  /^-{5,}\s*[A-Z][a-z]+day, ([A-Z][a-z]+) (\d{1,2}), (\d{4})\s*-{5,}\s*$/;

/** `2026년 5월 1일 금요일`, the undashed separator an iPhone export writes. */
export const BARE_DAY = /^(\d{4})년 (\d{1,2})월 (\d{1,2})일 [월화수목금토일]요일\s*$/;

/**
 * Android opens each day with the time of its first message on a line of its own:
 * `March 29, 2024 at 4:47 PM`, then `March 29, 2024 at 4:47 PM, 가온 : …`. Only
 * what follows tells it from somebody typing a time. `next` is the line below.
 * Returns that time, or null when the line is something else.
 */
export function dayOpening(line: string, next: string | undefined): number | null {
  if (next === undefined || !/^\S.{8,30}\d:\d{2}/.test(line)) return null;
  const follows = BARE_SYSTEM_LINE.test(next) || (next.startsWith(line) && /^[,:] /.test(next.slice(line.length)));
  return follows ? parseSavedAt(line) : null;
}

/**
 * Lines that look like messages but are part of one: old chat pasted into a new
 * message. Exports end a message with CRLF and break a line inside it with LF.
 * A file saved again elsewhere may have lost the difference, so a few stray LFs
 * among CRLFs are the only ones trusted.
 *
 * Text pasted from an export can hold CRLFs of its own. So once a paste has shown
 * itself, by an LF or by a message that opens with another's header, whatever is
 * older than the message it is in belongs to it too. `timeOf` reads a line's time,
 * and `bodyOf` what was said; without them only the LFs count.
 */
export function pastedLines(
  text: string,
  lines: readonly string[],
  anchor: RegExp,
  read?: { timeOf: (m: RegExpExecArray) => number; bodyOf: (m: RegExpExecArray) => string },
): ReadonlySet<number> {
  const soft = new Set<number>();
  if (text.includes("\r\n")) {
    let anchors = 0;
    let end = -1;
    let afterLf = false;
    for (let i = 0; i < lines.length; i++) {
      if (anchor.test(lines[i])) {
        anchors++;
        if (afterLf) soft.add(i);
      }
      end = text.indexOf("\n", end + 1);
      afterLf = end > 0 && text.charCodeAt(end - 1) !== 13;
    }
    if (soft.size * 100 > anchors) soft.clear();
  }
  if (read === undefined) return soft;

  const pasted = new Set(soft);
  let host = -Infinity;
  let pasting = false;
  for (let i = 0; i < lines.length; i++) {
    const m = anchor.exec(lines[i]);
    if (m === null) {
      // The next of several files put together may well be older.
      if (SAVED_AT.test(lines[i]) || SAVED_AT_EN.test(lines[i])) pasting = false;
      continue;
    }
    if (soft.has(i)) {
      pasting = true;
      continue;
    }
    const ts = read.timeOf(m);
    if (pasting && ts < host) {
      pasted.add(i);
      continue;
    }
    host = ts;
    pasting = anchor.test(read.bodyOf(m));
  }
  return pasted;
}

/** `--------------- 2023년 5월 29일 월요일 ---------------` */
export const DAY_SEPARATOR =
  /^-{5,}\s*(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s+\S+요일\s*-{5,}\s*$/;

/** `저장한 날짜 : 2023-05-29 22:35:19` (PC/Android) or `2023. 5. 29. 오후 10:35` (iOS) */
export const SAVED_AT = /^저장한 날짜\s*:\s*(.+?)\s*$/;

/** First line of every txt export: `채팅방이름 님과 카카오톡 대화` */
export const ROOM_TITLE = /^(.*?)\s*님(?:과|과의|와|와의)?\s*(?:카카오톡)?\s*대화\s*$/;

/**
 * A member event has no author field in any format, so it is the one system
 * shape we must recognise by content — PC exports write it as a bare line that
 * is otherwise indistinguishable from a continuation line. The verb has to come
 * straight after the name: `팀장님, 저 방금 집에 들어왔습니다` is someone talking.
 */
export const MEMBER_EVENT =
  /^\S.{0,60}?님(?:이|께서) (?:들어왔습니다|나갔습니다|.+님을 (?:초대했습니다|내보냈습니다))\.?$/;

const OWN_EVENT = /^님(?:이|께서) (?:들어왔습니다|나갔습니다|.+님을 (?:초대했습니다|내보냈습니다))\.?$/;
const OWN_EVENT_EN = new RegExp(`^\\s+${EVENT_EN}$`);

/**
 * A member event the export filed under the person it is about, as the CSV
 * does: `"가온","가온 invited 다솜 and 나린."`. Opening with the author's
 * own name is what tells it from someone saying `I left.`, and it holds however
 * many people were invited at once.
 */
export function isOwnMemberEvent(text: string, speaker: string): boolean {
  const name = speaker.trim();
  if (name === "" || !text.startsWith(name)) return false;
  const rest = text.slice(name.length);
  return OWN_EVENT.test(rest) || OWN_EVENT_EN.test(rest);
}

/**
 * 12-hour clock → 24-hour. 오전 12시 → 0, 오후 12시 → 12. A phone set to the
 * 24-hour clock exports no meridiem, and the hour is already right.
 */
export function hour24(meridiem: string | undefined, hour12: number): number {
  if (meridiem === undefined) return hour12;
  if (/^[AP]M$/i.test(meridiem)) return hour24En(meridiem, hour12);
  const h = hour12 % 12;
  return meridiem === "오전" ? h : h + 12;
}

/** 12-hour clock → 24-hour. 12 AM → 0, 12 PM → 12. */
export function hour24En(meridiem: string, hour12: number): number {
  const h = hour12 % 12;
  return meridiem.toUpperCase() === "AM" ? h : h + 12;
}

/**
 * Local-time epoch ms. Exports are written in the device's own timezone with no
 * offset marker, so the only sane reading is "local wall clock".
 */
export function localTs(
  year: number,
  month1: number,
  day: number,
  hour: number,
  minute: number,
  second = 0,
): number {
  return new Date(year, month1 - 1, day, hour, minute, second, 0).getTime();
}

/** Headerless lines above the first date have nothing to be dated by but it. */
export function dateLeading(messages: RawMessage[]): void {
  const firstTs = messages.find((msg) => msg.ts > 0)?.ts ?? 0;
  for (const msg of messages) {
    if (msg.ts > 0) break;
    msg.ts = firstTs;
  }
}

/**
 * Split on newlines while tolerating CRLF and a UTF-8 BOM.
 * Returns lines with no trailing `\r`.
 */
export function splitLines(text: string): string[] {
  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const lines = body.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.charCodeAt(l.length - 1) === 13) lines[i] = l.slice(0, -1);
  }
  return lines;
}

/** `KakaoTalk Chats 채팅방이름 (4)`, the title of an English Android export. */
const ROOM_TITLE_EN = /^KakaoTalk Chats?\s+(.+?)(?:\s+\(\d+\))?$/;

export function roomNameFrom(line: string | undefined): string | null {
  if (!line) return null;
  const m = ROOM_TITLE.exec(line.trim()) ?? ROOM_TITLE_EN.exec(line.trim());
  const name = m?.[1]?.trim();
  return name ? name : null;
}

export const MONTHS_EN = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
] as const;

/** `Aug` / `Sept` / `August` → 1-based month number, or 0 when unknown. */
export function monthFromEnglish(name: string): number {
  const key = name.slice(0, 3).toLowerCase();
  const index = MONTHS_EN.indexOf(key as (typeof MONTHS_EN)[number]);
  return index + 1;
}

/** `저장한 날짜 : 2023-05-29 22:35:19` → epoch ms, or null if unparseable. */
export function parseSavedAt(value: string): number | null {
  const english = new RegExp(
    `^([A-Za-z]{3,9})\\.? (\\d{1,2}), (\\d{4}) at (\\d{1,2}):(\\d{2})(?:${SP}(AM|PM))?$`,
  ).exec(value);
  if (english !== null) {
    const month = monthFromEnglish(english[1]);
    if (month > 0) {
      return localTs(+english[3], month, +english[2], hour24(english[6], +english[4]), +english[5]);
    }
  }

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (iso) {
    return localTs(+iso[1], +iso[2], +iso[3], +iso[4], +iso[5], iso[6] ? +iso[6] : 0);
  }
  const dotted = /^(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(오전|오후)?\s*(\d{1,2}):(\d{1,2})$/.exec(
    value,
  );
  if (dotted) {
    return localTs(+dotted[1], +dotted[2], +dotted[3], hour24(dotted[4], +dotted[5]), +dotted[6]);
  }
  const korean = /^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*(오전|오후)?\s*(\d{1,2}):(\d{1,2})$/.exec(
    value,
  );
  if (korean) {
    return localTs(+korean[1], +korean[2], +korean[3], hour24(korean[4], +korean[5]), +korean[6]);
  }
  return null;
}

/**
 * Split `홍길동 : 안녕 : 하세요` into author and body at the FIRST separator.
 * Returns null when the line names no author, which is how every txt-format
 * system line looks. v1 destructured this into two variables and called
 * `.split` on the resulting `undefined`, which threw and aborted the whole
 * analysis on the first `님을 초대했습니다` line.
 */
export function splitAuthor(rest: string): { speaker: string; text: string } | null {
  const at = rest.indexOf(" : ");
  if (at < 0) return null;
  return { speaker: rest.slice(0, at), text: rest.slice(at + 3) };
}
