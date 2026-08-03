import type { ParseResult, RawMessage } from "../types";
import {
  DAY_SEPARATOR,
  MEMBER_EVENT,
  ROOM_TITLE,
  SAVED_AT,
  hour24,
  localTs,
  parseSavedAt,
  roomNameFrom,
  splitLines,
} from "./common";

/** `[홍길동] [오후 10:35] 안녕` */
export const PC_ANCHOR = /^\[(.+?)\] \[(오전|오후) (\d{1,2}):(\d{2})\] (.*)$/;

/**
 * The desktop export carries the date only on separator lines, so the scanner
 * has to hold the current day. v1 split the whole file on the literal
 * `"\n--------------- 20"`, which hardcoded the century and depended on a
 * `slice(0, 34)` prefix check that shifts with two-digit months.
 */
export function parsePcTxt(text: string): ParseResult {
  const lines = splitLines(text);
  const messages: RawMessage[] = [];
  let skippedLines = 0;
  let savedAt: number | null = null;

  let year = 0;
  let month = 0;
  let day = 0;
  let lastTs = 0;

  let openSpeaker: string | null = null;
  let openParts: string[] | null = null;
  let openTs = 0;

  const flush = () => {
    if (openParts === null) return;
    while (openParts.length > 1 && openParts[openParts.length - 1] === "") openParts.pop();
    messages.push({ ts: openTs, speaker: openSpeaker, text: openParts.join("\n") });
    openParts = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    const sep = DAY_SEPARATOR.exec(line);
    if (sep !== null) {
      flush();
      year = +sep[1];
      month = +sep[2];
      day = +sep[3];
      lastTs = localTs(year, month, day, 0, 0);
      continue;
    }

    const m = PC_ANCHOR.exec(line);
    if (m !== null && year !== 0) {
      flush();
      openTs = localTs(year, month, day, hour24(m[2], +m[3]), +m[4]);
      lastTs = openTs;
      openSpeaker = m[1];
      openParts = [m[5]];
      continue;
    }

    // A bare line here is ambiguous: it is either the second line of a
    // multi-line message or a system notice, since neither is bracketed. Only
    // the unmistakable member-event shape is pulled out as a system line.
    if (year !== 0 && MEMBER_EVENT.test(line)) {
      flush();
      messages.push({ ts: lastTs, speaker: null, text: line });
      continue;
    }

    const saved = SAVED_AT.exec(line);
    if (saved !== null) {
      // Hand-concatenated part-files: close the open message and take the
      // room-title line back off it.
      if (openParts !== null && openParts.length > 1 && ROOM_TITLE.test(openParts.at(-1)!)) {
        openParts.pop();
      }
      flush();
      if (savedAt === null) savedAt = parseSavedAt(saved[1]);
      continue;
    }

    if (openParts !== null) {
      openParts.push(line);
      continue;
    }

    if (line === "") continue;
    if (i === 0) continue;
    skippedLines++;
  }
  flush();

  return {
    format: "pc-txt",
    roomName: roomNameFrom(lines[0]),
    savedAt,
    messages,
    skippedLines,
  };
}
