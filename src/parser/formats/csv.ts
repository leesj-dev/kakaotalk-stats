import type { ParseResult, RawMessage } from "../types";
import { BARE_SYSTEM_LINE, dateLeading, localTs, splitLines } from "./common";

/** `2023-05-29 22:35:19,"홍길동","안녕` */
export const CSV_ANCHOR = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2}),(.*)$/;

/**
 * What follows the time in a real record: a name, then a comma. KakaoTalk quotes
 * every name, so in a file that does, `2024-01-02 12:00:00,회의,3층` is the
 * second line of somebody's message. A file saved again elsewhere may not.
 */
const QUOTED_USER = /^(?:".*?")?,/;
const ANY_USER = /^[^,]*,/;

export const CSV_HEADER = /^Date,\s*User,\s*Message\s*$/i;

/**
 * KakaoTalk's CSV export is not valid CSV: multi-line message fields open a
 * quote and never close it (only system rows do), so a conforming CSV reader
 * either stalls or swallows the rest of the file. Records are therefore
 * delimited by the timestamp anchor and fields are read by hand.
 *
 * v1 used `line.split(",", 3)`, which truncated every message at its first
 * comma, and `message.slice(1, -1)`, which ate the last character of every
 * message that did have a closing quote.
 */
export function parseCsv(text: string): ParseResult {
  const lines = splitLines(text);
  const messages: RawMessage[] = [];
  let skippedLines = 0;

  // Set by the first record.
  let quoted: boolean | null = null;

  let openTs = 0;
  let openSpeaker: string | null = null;
  let openParts: string[] | null = null;

  const flush = () => {
    if (openParts === null) return;
    // A file ending in a newline leaves one empty continuation line behind.
    while (openParts.length > 1 && openParts[openParts.length - 1] === "") openParts.pop();
    messages.push({
      ts: openTs,
      speaker: openSpeaker,
      text: cleanMessageField(openParts.join("\n")),
    });
    openParts = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    const m = CSV_ANCHOR.exec(line);
    if (m !== null && (quoted === true ? QUOTED_USER : ANY_USER).test(m[7])) {
      if (!m[7].startsWith(",")) quoted ??= m[7].startsWith('"');
      flush();
      openTs = localTs(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6]);
      const { field, rest } = readField(m[7]);
      // An event with nobody to file it under leaves the field empty.
      openSpeaker = field.trim() === "" ? null : field;
      openParts = [rest];
      continue;
    }

    // Checked before the continuation branch: users concatenate part-files by
    // hand, and a header appearing mid-stream must close the open record rather
    // than be glued to the end of it.
    if (CSV_HEADER.test(line)) {
      flush();
      continue;
    }

    // A deleted message loses its time, and usually its author, but keeps its
    // columns: `,"","The message has been deleted."`. It happened after the
    // record above it, whose text it would otherwise be welded onto.
    if (line.startsWith(",")) {
      const { rest } = readField(line.slice(1));
      const text = cleanMessageField(rest);
      if (BARE_SYSTEM_LINE.test(text)) {
        flush();
        messages.push({ ts: openTs, speaker: null, text: text.trim() });
        continue;
      }
    }

    if (openParts !== null) {
      openParts.push(line);
      continue;
    }

    if (line === "") continue;
    skippedLines++;
  }
  flush();
  dateLeading(messages);

  return {
    format: "csv",
    // The CSV export carries no room title line — the caller falls back to the
    // filename.
    roomName: null,
    savedAt: null,
    messages,
    skippedLines,
  };
}

/**
 * Read one CSV field off the front of `s` and return it with the remainder
 * (the delimiting comma consumed). Handles `""` escapes and tolerates an
 * unquoted field.
 */
function readField(s: string): { field: string; rest: string } {
  if (s.charCodeAt(0) !== 34 /* " */) {
    const comma = s.indexOf(",");
    if (comma < 0) return { field: s, rest: "" };
    return { field: s.slice(0, comma), rest: s.slice(comma + 1) };
  }

  let out = "";
  let i = 1;
  while (i < s.length) {
    const c = s.charCodeAt(i);
    if (c === 34) {
      if (s.charCodeAt(i + 1) === 34) {
        out += '"';
        i += 2;
        continue;
      }
      i++; // closing quote
      break;
    }
    out += s[i];
    i++;
  }
  if (s.charCodeAt(i) === 44 /* , */) i++;
  return { field: out, rest: s.slice(i) };
}

/**
 * The message field is the record's tail, so it is unwrapped rather than
 * parsed: strip the opening quote, strip a closing quote only when the field
 * actually has one, and undo `""` escaping.
 */
function cleanMessageField(s: string): string {
  let out = s;
  if (out.charCodeAt(0) === 34) out = out.slice(1);
  if (out.length > 0 && out.charCodeAt(out.length - 1) === 34) {
    // Only a lone trailing quote closes the field; `…""` is an escaped quote.
    let run = 0;
    for (let i = out.length - 1; i >= 0 && out.charCodeAt(i) === 34; i--) run++;
    if (run % 2 === 1) out = out.slice(0, -1);
  }
  return out.indexOf('""') < 0 ? out : out.replace(/""/g, '"');
}
