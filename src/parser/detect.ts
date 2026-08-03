import type { ParseResult, SourceFormat } from "./types";
import { splitLines } from "./formats/common";
import { ANDROID_ANCHOR, IOS_ANCHOR, parseDatedTxt } from "./formats/datedTxt";
import { IOS_EN_ANCHOR, parseIosEn } from "./formats/iosEn";
import { PC_ANCHOR, parsePcTxt } from "./formats/pcTxt";
import { CSV_ANCHOR, CSV_HEADER, parseCsv } from "./formats/csv";

const ANCHORS: ReadonlyArray<readonly [SourceFormat, RegExp]> = [
  ["android", ANDROID_ANCHOR],
  ["ios", IOS_ANCHOR],
  ["ios-en", IOS_EN_ANCHOR],
  ["pc-txt", PC_ANCHOR],
  ["csv", CSV_ANCHOR],
];

/** How many leading lines to sample. Enough to clear the header block. */
const SAMPLE_LINES = 2000;
/** Below this share of sampled lines we do not trust the guess. */
const MIN_RATIO = 0.15;
const MIN_HITS = 3;

export interface Detection {
  format: SourceFormat;
  confidence: number;
  scores: Record<SourceFormat, number>;
}

/**
 * v1 made the user pick their OS from four icons and threw a generic
 * "분석에 실패했습니다" alert when they picked wrong. The four anchors are
 * mutually exclusive enough to just measure.
 */
export function detectFormat(text: string): Detection | null {
  const lines = splitLines(text.slice(0, 1 << 20));
  const sample: string[] = [];
  for (let i = 0; i < lines.length && sample.length < SAMPLE_LINES; i++) {
    if (lines[i] !== "") sample.push(lines[i]);
  }
  if (sample.length === 0) return null;

  const scores = { android: 0, ios: 0, "ios-en": 0, "pc-txt": 0, csv: 0 } as Record<
    SourceFormat,
    number
  >;
  const hits = { android: 0, ios: 0, "ios-en": 0, "pc-txt": 0, csv: 0 } as Record<
    SourceFormat,
    number
  >;

  for (const line of sample) {
    for (const [format, anchor] of ANCHORS) {
      if (anchor.test(line)) hits[format]++;
    }
  }

  for (const [format] of ANCHORS) scores[format] = hits[format] / sample.length;

  // The CSV header is unambiguous; nothing else in any format produces it.
  if (sample.some((l) => CSV_HEADER.test(l)) && hits.csv >= MIN_HITS) {
    return { format: "csv", confidence: Math.max(scores.csv, 0.9), scores };
  }

  let best: SourceFormat = "android";
  for (const [format] of ANCHORS) {
    if (scores[format] > scores[best]) best = format;
  }

  if (hits[best] < MIN_HITS || scores[best] < MIN_RATIO) return null;
  return { format: best, confidence: scores[best], scores };
}

export function parseWithFormat(text: string, format: SourceFormat): ParseResult {
  switch (format) {
    case "android":
      return parseDatedTxt(text, ANDROID_ANCHOR, "android");
    case "ios":
      return parseDatedTxt(text, IOS_ANCHOR, "ios");
    case "ios-en":
      return parseIosEn(text);
    case "pc-txt":
      return parsePcTxt(text);
    case "csv":
      return parseCsv(text);
  }
}

export class UnknownFormatError extends Error {
  constructor() {
    super("카카오톡 대화 파일 형식을 인식하지 못했습니다.");
    this.name = "UnknownFormatError";
  }
}

export function parseAuto(text: string): ParseResult {
  const detected = detectFormat(text);
  if (detected === null) throw new UnknownFormatError();
  return parseWithFormat(text, detected.format);
}
