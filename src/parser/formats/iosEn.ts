import type { ParseResult, RawMessage } from "../types";
import {
  BARE_SYSTEM_LINE,
  DAY_SEPARATOR_EN,
  SAVED_AT_EN,
  SP,
  dateLeading,
  dayOpening,
  hour24,
  localTs,
  monthFromEnglish,
  pastedLines,
  parseSavedAt,
  roomNameFrom,
  splitAuthor,
  splitLines,
} from "./common";

/**
 * `Aug 2, 2022 at 10:49 PM, 가온 : Hello`
 * `Aug 2, 2022 at 10:49 PM: 가온 invited 나린 and 다솜 .`
 *
 * `October 1, 2026, 8:30 AM, Alex : Good morning` (Android)
 *
 * The separator after the meridiem is the tell: a comma introduces an author,
 * a colon means the app is talking. The space before AM/PM is U+202F — see
 * `SP` in common.ts. A phone on the 24-hour clock writes no meridiem at all.
 */
export const IOS_EN_ANCHOR = new RegExp(
  `^([A-Za-z]{3,9})\\.? (\\d{1,2}), (\\d{4})(?: at|,) (\\d{1,2}):(\\d{2})(?:${SP}(AM|PM))?([,:]) (.*)$`,
);

const timeOf = (m: RegExpExecArray) => localTs(+m[3], monthFromEnglish(m[1]), +m[2], hour24(m[6], +m[4]), +m[5]);

export function parseIosEn(text: string): ParseResult {
  const lines = splitLines(text);
  const pasted = pastedLines(text, lines, IOS_EN_ANCHOR, { timeOf, bodyOf: (m) => splitAuthor(m[8])?.text ?? "" });
  const messages: RawMessage[] = [];
  let skippedLines = 0;
  let savedAt: number | null = null;

  let openTs = 0;
  let openSpeaker: string | null = null;
  let openParts: string[] | null = null;
  let lastTs = 0;

  const flush = () => {
    if (openParts === null) return;
    while (openParts.length > 1 && openParts[openParts.length - 1] === "") openParts.pop();
    messages.push({ ts: openTs, speaker: openSpeaker, text: openParts.join("\n") });
    openParts = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    const m = pasted.has(i) ? null : IOS_EN_ANCHOR.exec(line);
    if (m !== null) {
      const month = monthFromEnglish(m[1]);
      if (month > 0) {
        flush();
        openTs = timeOf(m);
        lastTs = openTs;

        if (m[7] === ":") {
          // No author field at all — the app wrote this line.
          openSpeaker = null;
          openParts = [m[8]];
        } else {
          const split = splitAuthor(m[8]);
          if (split === null) {
            openSpeaker = null;
            openParts = [m[8]];
          } else {
            openSpeaker = split.speaker;
            openParts = [split.text];
          }
        }
        continue;
      }
    }

    const opening = dayOpening(line, lines[i + 1]);
    if (opening !== null) {
      flush();
      lastTs = opening;
      continue;
    }

    // A deleted message keeps no header in this format, so it arrives as a bare
    // sentence. Without this it would be welded onto the message above it.
    if (BARE_SYSTEM_LINE.test(line)) {
      flush();
      messages.push({ ts: lastTs, speaker: null, text: line.trim() });
      continue;
    }

    const day = DAY_SEPARATOR_EN.exec(line);
    if (day !== null) {
      flush();
      // A headerless line right after this belongs to the new day. At the top of a
      // part-file the day may be well under way, so there `dateLeading` dates it.
      if (messages.length > 0) lastTs = Math.max(lastTs, localTs(+day[3], monthFromEnglish(day[1]), +day[2], 0, 0));
      continue;
    }

    const saved = SAVED_AT_EN.exec(line);
    if (saved !== null) {
      flush();
      if (savedAt === null) savedAt = parseSavedAt(saved[1]);
      continue;
    }

    if (openParts !== null) {
      openParts.push(line);
      continue;
    }

    if (line === "") continue;
    if (i === 0) continue; // the export names itself on the first line
    skippedLines++;
  }
  flush();

  dateLeading(messages);

  return {
    format: "ios-en",
    // An iPhone export opens with its own filename, not a room title.
    roomName: roomNameFrom(lines[0]),
    savedAt,
    messages,
    skippedLines,
  };
}
