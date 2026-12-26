import type { ParseResult, RawMessage, SourceFormat } from "../types";
import {
  BARE_DAY,
  BARE_SYSTEM_LINE,
  DAY_SEPARATOR,
  ROOM_TITLE,
  SAVED_AT,
  SP,
  dateLeading,
  dayOpening,
  hour24,
  localTs,
  pastedLines,
  parseSavedAt,
  roomNameFrom,
  splitAuthor,
  splitLines,
} from "./common";

/**
 * Android and iOS exports differ only in how they spell the date, so both run
 * through this scanner. Capture groups must be
 * `(year)(month)(day)(오전|오후)?(hour)(minute)([,:])(rest)`. A colon after the
 * time means the app is talking: `2026. 5. 1. 오후 8:00: 윤아님이 들어왔습니다.`
 */
export const ANDROID_ANCHOR = new RegExp(
  `^(\\d{4})년${SP}(\\d{1,2})월${SP}(\\d{1,2})일${SP}(?:(오전|오후)${SP})?(\\d{1,2}):(\\d{2})([,:]) (.*)$`,
);

export const IOS_ANCHOR = new RegExp(
  `^(\\d{4})\\.${SP}(\\d{1,2})\\.${SP}(\\d{1,2})\\.${SP}(?:(오전|오후)${SP})?(\\d{1,2}):(\\d{1,2})([,:]) (.*)$`,
);

const timeOf = (m: RegExpExecArray) => localTs(+m[1], +m[2], +m[3], hour24(m[4], +m[5]), +m[6]);

const isDaySeparator = (line: string) => DAY_SEPARATOR.test(line) || BARE_DAY.test(line);

/**
 * v1 welded continuation lines on by running a global negative-lookahead regex
 * across the entire 19 MB string. This walks lines instead: a line that matches
 * the anchor opens a new message, anything else belongs to the message above it.
 * Same semantics, bounded memory, and it can report what it skipped.
 */
export function parseDatedTxt(
  text: string,
  anchor: RegExp,
  format: SourceFormat,
): ParseResult {
  const lines = splitLines(text);
  const pasted = pastedLines(text, lines, anchor, { timeOf, bodyOf: (m) => splitAuthor(m[8])?.text ?? "" });
  const messages: RawMessage[] = [];
  let skippedLines = 0;
  let savedAt: number | null = null;

  // Continuation lines are appended to this buffer, then flushed as one message.
  let openTs = 0;
  let lastTs = 0;
  let openSpeaker: string | null = null;
  let openParts: string[] | null = null;

  const flush = () => {
    if (openParts === null) return;
    messages.push({ ts: openTs, speaker: openSpeaker, text: openParts.join("\n") });
    openParts = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    const m = pasted.has(i) ? null : anchor.exec(line);
    if (m !== null) {
      flush();
      openTs = timeOf(m);
      lastTs = openTs;
      const rest = m[8];
      const split = m[7] === ":" ? null : splitAuthor(rest);
      if (split === null) {
        // A dated line with no author is a system notice. v1 crashed here.
        openSpeaker = null;
        openParts = [rest];
      } else {
        openSpeaker = split.speaker;
        openParts = [split.text];
      }
      continue;
    }

    const opening = dayOpening(line, lines[i + 1]);
    if (opening !== null) {
      flush();
      lastTs = opening;
      continue;
    }

    // A deleted message keeps neither its time nor its author.
    if (BARE_SYSTEM_LINE.test(line)) {
      flush();
      messages.push({ ts: lastTs, speaker: null, text: line.trim() });
      continue;
    }

    // One right after this belongs to the new day, unless it opens a part-file:
    // the day may be well under way there, so `dateLeading` dates it.
    const day = DAY_SEPARATOR.exec(line) ?? BARE_DAY.exec(line);
    if (day !== null && (messages.length > 0 || openParts !== null)) lastTs = Math.max(lastTs, localTs(+day[1], +day[2], +day[3], 0, 0));

    const saved = SAVED_AT.exec(line);
    if (saved !== null) {
      // A header line here means the user concatenated part-files by hand. Close
      // the open message and take the room-title line back off it.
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

    // Nothing open yet: we are still in the header block.
    if (line === "") continue;
    if (isDaySeparator(line)) continue;
    if (i === 0) continue; // room title, read separately below
    skippedLines++;
  }
  flush();

  // Day separators and blank lines inside a message body are export chrome, not
  // content — strip them from the joined text now that message bounds are known.
  for (const msg of messages) {
    if (msg.text.indexOf("\n") < 0) continue;
    const kept: string[] = [];
    for (const part of msg.text.split("\n")) {
      if (isDaySeparator(part)) continue;
      kept.push(part);
    }
    while (kept.length > 1 && kept[kept.length - 1] === "") kept.pop();
    msg.text = kept.join("\n");
  }

  dateLeading(messages);

  return {
    format,
    roomName: roomNameFrom(lines[0]),
    savedAt,
    messages,
    skippedLines,
  };
}
