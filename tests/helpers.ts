import {
  buildCorpus,
  detectFormat,
  parseWithFormat,
  type Corpus,
  type ParseResult,
  type RawMessage,
  type SourceFormat,
} from "../src/parser";

/** Parse an export the way the upload screen does, by detecting its format. */
export function parseAuto(text: string): ParseResult {
  const detected = detectFormat(text);
  if (detected === null) throw new Error("format not detected");
  return parseWithFormat(text, detected.format);
}

/** A room holding exactly these messages. Only a CSV has them to the second. */
export function corpusOf(messages: RawMessage[], format: SourceFormat = "android"): Corpus {
  return buildCorpus([{ format, roomName: "t", messages, skippedLines: 0 }], { roomId: "t", roomName: "t" });
}
