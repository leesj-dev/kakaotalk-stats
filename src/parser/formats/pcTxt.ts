import type { ParseResult, RawMessage } from "../types";
import {
  BARE_SYSTEM_LINE,
  CHATROOM_EVENT_EN,
  DASHED_DAY_EN,
  DAY_SEPARATOR,
  MEMBER_EVENT,
  ROOM_TITLE,
  SAVED_AT,
  SAVED_AT_EN,
  SP,
  hour24,
  isOwnMemberEvent,
  localTs,
  monthFromEnglish,
  parseSavedAt,
  pastedLines,
  roomNameFrom,
  splitLines,
} from "./common";

/** `[홍길동] [오후 10:35] 안녕`, `[홍길동] [22:35] 안녕`, `[Mina] [10:35 PM] Hi` */
export const PC_ANCHOR = new RegExp(
  `^\\[(.+?)\\] \\[(?:(오전|오후)${SP})?(\\d{1,2}):(\\d{2})(?:${SP}(AM|PM))?\\] (.*)$`,
);

const HIDDEN_NOTICE = /^채팅방 관리자가 메시지를 가렸습니다\.$/;

/** `가온님이 ChatGPT을 추가했습니다.` The particle does not follow the name's sound. */
const BOT_ADDED = /^\S.{0,60}?님이 (.+)[을를] 추가했습니다\.$/;

/**
 * The desktop export carries the date only on separator lines, so the scanner
 * has to hold the current day. v1 split the whole file on the literal
 * `"\n--------------- 20"`, which hardcoded the century and depended on a
 * `slice(0, 34)` prefix check that shifts with two-digit months.
 */
export function parsePcTxt(text: string): ParseResult {
  const lines = splitLines(text);
  const pasted = pastedLines(text, lines, PC_ANCHOR);
  // `Ben left.` is an event only where Ben is someone in the room.
  const names = new Set<string>();
  for (const line of lines) {
    const m = PC_ANCHOR.exec(line);
    if (m !== null) names.add(m[1]);
  }
  const isEvent = (line: string) => {
    if (MEMBER_EVENT.test(line) || CHATROOM_EVENT_EN.test(line)) return true;
    // `팀장님이 기능을 추가했습니다.` is someone talking; a bot has spoken here.
    const bot = BOT_ADDED.exec(line);
    if (bot !== null) return names.has(bot[1]);
    if (!/ (?:invited|joined|left|entered|removed)\b/.test(line)) return false;
    for (const name of names) if (isOwnMemberEvent(line, name)) return true;
    return false;
  };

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
    const sepEn = sep === null ? DASHED_DAY_EN.exec(line) : null;
    if (sep !== null || sepEn !== null) {
      flush();
      if (sep !== null) [year, month, day] = [+sep[1], +sep[2], +sep[3]];
      else if (sepEn !== null) {
        [year, month, day] = [+sepEn[3], monthFromEnglish(sepEn[1]), +sepEn[2]];
      }
      lastTs = localTs(year, month, day, 0, 0);
      continue;
    }

    const m = pasted.has(i) ? null : PC_ANCHOR.exec(line);
    if (m !== null && year !== 0) {
      flush();
      openTs = localTs(year, month, day, hour24(m[2] ?? m[5], +m[3]), +m[4]);
      lastTs = openTs;
      openSpeaker = m[1];
      openParts = [m[6]];
      continue;
    }

    // A bare line here is ambiguous: it is either the second line of a
    // multi-line message or a system notice, since neither is bracketed. Only
    // the unmistakable member-event shape is pulled out as a system line.
    if (year !== 0 && (isEvent(line) || HIDDEN_NOTICE.test(line) || BARE_SYSTEM_LINE.test(line))) {
      flush();
      messages.push({ ts: lastTs, speaker: null, text: line });
      continue;
    }

    const saved = SAVED_AT.exec(line) ?? SAVED_AT_EN.exec(line);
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
