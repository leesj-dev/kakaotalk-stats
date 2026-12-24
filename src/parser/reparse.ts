import { buildCorpus, extendCorpus, messagesOf, type Extended } from "./corpus";
import { decodeBuffer } from "./decode";
import { detectFormat, parseWithFormat } from "./detect";
import { SOURCE_RESOLUTION_MS, type Corpus, type ParseResult, type SourceFormat } from "./types";

/**
 * Bumped when the same file would be read into other messages: another time,
 * name or text. Rooms saved with their files are then read again by themselves;
 * the rest are marked in the list. What *kind* a message is does not count,
 * because that is worked out again on every load.
 */
export const PARSER_SCHEMA = 2;

export interface OriginalFile {
  buffer: ArrayBuffer;
  /** only when the reader picked it over detection */
  format?: SourceFormat;
}

/**
 * Read a saved room again from the files it was made of. Speakers keep their
 * index, which the reader's selection is saved by. Null when a file cannot be
 * read any more, so that the room stays as it was.
 */
export function reparse(base: Corpus, files: readonly OriginalFile[]): Corpus | null {
  const results: ParseResult[] = [];
  for (const file of files) {
    const { text } = decodeBuffer(file.buffer);
    const format = file.format ?? detectFormat(text)?.format;
    if (format === undefined) return null;
    const result = parseWithFormat(text, format);
    if (result.messages.length === 0) return null;
    results.push(result);
  }
  if (results.length === 0) return null;
  return buildCorpus(results, { roomId: base.roomId, roomName: base.roomName, speakers: base.speakers });
}

export interface Replaced extends Extended {
  /** saved messages that gave way to the new reading */
  replaced: number;
  /** true when nothing of the old reading is left */
  complete: boolean;
}

/**
 * Put newly exported files in place of what an older parser made of the same
 * days. Merging would keep both readings of every message the two disagree on.
 * Messages outside the files' days stay. Null when the files do not look like
 * the same chat, since this is the one path that drops saved messages.
 */
export function replaceCorpus(base: Corpus, results: ParseResult[]): Replaced | null {
  const minute = (ts: number) => Math.floor(ts / 60_000);
  const hasSeconds = (format: SourceFormat) => SOURCE_RESOLUTION_MS[format] === 1_000;
  const spans = results.map(({ messages, format }) => {
    let [from, to] = [Infinity, -Infinity];
    for (const { ts } of messages) {
      from = Math.min(from, ts);
      to = Math.max(to, ts);
    }
    return { from, to, exact: hasSeconds(format) };
  });
  const all = messagesOf(base);
  // A CSV that starts at 9:00:55 says nothing of what was said at 9:00:01.
  const covered = ({ ts }: { ts: number }) => {
    const known = hasSeconds(base.format) || ts % 60_000 !== 0;
    return spans.some(({ from, to, exact }) =>
      exact && known ? ts >= from && ts <= to : minute(ts) >= minute(from) && minute(ts) <= minute(to));
  };
  const outside = all.filter((msg) => !covered(msg));
  const replaced = all.length - outside.length;

  const { overlap } = extendCorpus(base, results);
  if (replaced === 0 || overlap * 2 < replaced) return null;

  const kept: ParseResult = { format: base.format, roomName: base.roomName, savedAt: null, messages: outside, skippedLines: 0 };
  const corpus = buildCorpus(outside.length === 0 ? results : [kept, ...results], {
    roomId: base.roomId,
    roomName: base.roomName,
    speakers: base.speakers,
  });
  return { corpus, added: Math.max(0, corpus.n - base.n), overlap, replaced, complete: outside.length === 0 };
}

/** Whether the new files hold everything the room had, so its earlier files need not be kept. */
export function supersedes(base: Corpus, results: ParseResult[], overlap: number): boolean {
  if (overlap < base.n) return false;
  // A txt repeats the messages of a CSV without their seconds.
  return results.every((r) => SOURCE_RESOLUTION_MS[r.format] === 1_000) || base.ts.every((ts) => ts % 60_000 === 0);
}
