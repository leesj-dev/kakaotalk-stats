/** Shared pieces of the export formats. */

/**
 * Apple's date formatter separates the time from AM/PM with U+202F, a NARROW
 * NO-BREAK SPACE — not the ordinary space it looks like. An anchor written with
 * a plain ` ` matches nothing in an English iOS export. Korean exports have been
 * seen with U+00A0 in the same role, so both are accepted everywhere.
 */
export const SP = "[ \\u00A0\\u202F\\u2007]";

/** `Tuesday, August 2, 2022` — the English day separator, no dashes. */
export const DAY_SEPARATOR_EN =
  /^(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day, (?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4}\s*$/;

/** `Date Saved : Aug 2, 2026 at 6:37 PM` */
export const SAVED_AT_EN = /^Date Saved\s*:\s*(.+?)\s*$/;

/**
 * English member events. Kept separate from the Korean pattern because the two
 * share no vocabulary, and both have to work on the same file — a chat can be
 * exported in English while the participants have Korean names.
 */
export const MEMBER_EVENT_EN =
  /\b(?:invited|joined|left|has left|was removed|has been removed|entered)\b.{0,80}$/i;

/**
 * Lines the app writes with no timestamp and no author at all. In an English
 * iOS export a deleted message loses its entire header and appears as this bare
 * sentence, so a line-oriented scanner would otherwise weld it onto whatever
 * message came before it.
 */
export const BARE_SYSTEM_LINE = /^(?:The message has been deleted\.|삭제된 메시지입니다\.)\s*$/;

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
 * is otherwise indistinguishable from a continuation line.
 */
export const MEMBER_EVENT =
  /^.{1,120}?님(?:이|을|과|,).{0,120}?(?:들어왔습니다|나갔습니다|초대했습니다|내보냈습니다|나갔습니다\.)\.?$/;

/** 12-hour clock → 24-hour. 오전 12시 → 0, 오후 12시 → 12. */
export function hour24(meridiem: string, hour12: number): number {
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

export function roomNameFrom(line: string | undefined): string | null {
  if (!line) return null;
  const m = ROOM_TITLE.exec(line.trim());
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
    `^([A-Za-z]{3,9})\\.? (\\d{1,2}), (\\d{4}) at (\\d{1,2}):(\\d{2})${SP}(AM|PM)$`,
  ).exec(value);
  if (english !== null) {
    const month = monthFromEnglish(english[1]);
    if (month > 0) {
      return localTs(+english[3], month, +english[2], hour24En(english[6], +english[4]), +english[5]);
    }
  }

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (iso) {
    return localTs(+iso[1], +iso[2], +iso[3], +iso[4], +iso[5], iso[6] ? +iso[6] : 0);
  }
  const dotted = /^(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(오전|오후)\s*(\d{1,2}):(\d{1,2})$/.exec(
    value,
  );
  if (dotted) {
    return localTs(+dotted[1], +dotted[2], +dotted[3], hour24(dotted[4], +dotted[5]), +dotted[6]);
  }
  const korean = /^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*(오전|오후)\s*(\d{1,2}):(\d{1,2})$/.exec(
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
