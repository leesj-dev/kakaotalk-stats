export * from "./types";
export { detectFormat, parseAuto, parseWithFormat, UnknownFormatError } from "./detect";
export type { Detection } from "./detect";
export { classify, extractDomains, URL_PATTERN, withoutLinks } from "./classify";
export { buildCorpus, corpusTransferables, extendCorpus, messagesOf, presentSpeakers } from "./corpus";
export { PARSER_SCHEMA, reparse, replaceCorpus, supersedes } from "./reparse";
export { decodeBuffer } from "./decode";
export { isZip, unzipTexts } from "./zip";

import { buildCorpus } from "./corpus";
import { decodeBuffer } from "./decode";
import { detectFormat, parseWithFormat, UnknownFormatError } from "./detect";
import type { Corpus, ParseResult, SourceFormat } from "./types";

export interface SourceFile {
  name: string;
  buffer: ArrayBuffer;
}

export interface ParseFilesOptions {
  roomId: string;
  /** Overrides detection; used only when detection came back unsure. */
  format?: SourceFormat;
  onProgress?: (done: number, total: number) => void;
}

/**
 * Strip the export suffix so a filename can stand in for a missing room title.
 *
 * Returns "" when the filename carries no name at all. An English iOS export is
 * called `Talk_2026.8.2 15:25-1.txt` — pure boilerplate, and using it as the
 * report's headline is worse than admitting we do not know.
 */
export function roomNameFromFilename(name: string): string {
  return name
    .replace(/\.(txt|csv|zip)$/i, "")
    .replace(/^KakaoTalk(?:_Chat|Chats?)?[_-]?/i, "")
    .replace(/^KakaoTalk_\d+_\d+/i, "")
    .replace(/^Talk_\d{4}[.\-/]\d{1,2}[.\-/]\d{1,2}[\s_]*\d{1,2}[:.]\d{2}(-\d+)?$/i, "")
    .replace(/[_-]?\d{4}[-_.]?\d{2}[-_.]?\d{2}.*$/, "")
    .replace(/\s*님과(?:의)?\s*카카오톡\s*대화\s*$/, "")
    .trim();
}

/**
 * Decode → detect → parse → columnarise. One room, one or more files.
 */
export function parseFiles(files: SourceFile[], opts: ParseFilesOptions): Corpus {
  const results: ParseResult[] = [];
  let roomName: string | null = null;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const { text } = decodeBuffer(file.buffer);

    let format = opts.format;
    if (format === undefined) {
      const detected = detectFormat(text);
      if (detected === null) throw new UnknownFormatError();
      format = detected.format;
    }

    const result = parseWithFormat(text, format);
    if (roomName === null && result.roomName !== null) roomName = result.roomName;
    results.push(result);
    opts.onProgress?.(i + 1, files.length);
  }

  if (roomName === null || roomName === "") {
    roomName = roomNameFromFilename(files[0]?.name ?? "") || "이름 없는 채팅방";
  }

  return buildCorpus(results, { roomId: opts.roomId, roomName });
}
