import type { ParseResult, SourceFormat } from "./types";
import { SAVED_AT, SAVED_AT_EN, splitLines } from "./formats/common";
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
/** This many headers are no accident, however long the messages between them. */
const PLENTY = 10;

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
  if (sample.some((l) => CSV_HEADER.test(l)) && hits.csv > 0) {
    return { format: "csv", confidence: Math.max(scores.csv, 0.9), scores };
  }

  let best: SourceFormat = "android";
  for (const [format] of ANCHORS) {
    if (scores[format] > scores[best]) best = format;
  }

  // The last part of a split export may hold a single message. Its own title
  // block says what it is.
  const titled = sample.slice(0, 5).some((l) => SAVED_AT.test(l) || SAVED_AT_EN.test(l));
  if (titled && hits[best] > 0) return { format: best, confidence: Math.max(scores[best], 0.9), scores };
  if (hits[best] < MIN_HITS) return null;
  const runnerUp = Math.max(...ANCHORS.filter(([f]) => f !== best).map(([f]) => hits[f]));
  if (scores[best] < MIN_RATIO && !(hits[best] >= PLENTY && hits[best] >= runnerUp * 5)) return null;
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
  /** `name` when the reader picked several files and has to know which. */
  constructor(name?: string) {
    super(name === undefined ? "카카오톡 대화 파일 형식을 인식하지 못했습니다." : `카카오톡 대화 파일이 아닌 것 같습니다: ${name}`);
    this.name = "UnknownFormatError";
  }
}

export function parseAuto(text: string): ParseResult {
  const detected = detectFormat(text);
  if (detected === null) throw new UnknownFormatError();
  return parseWithFormat(text, detected.format);
}
