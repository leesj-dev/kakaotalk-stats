/**
 * Which KakaoTalk export a file came from. Detected, never asked.
 *
 * The language belongs here because it changes the line shape, not just the
 * wording: an English iOS export dates a message `Aug 2, 2022 at 10:49 PM`,
 * which shares no structure with the Korean `2022. 8. 2. 오후 10:49`.
 */
export type SourceFormat = "android" | "ios" | "ios-en" | "pc-txt" | "csv";

export const SOURCE_LABEL: Record<SourceFormat, string> = {
  android: "안드로이드",
  ios: "아이폰",
  "ios-en": "휴대폰 (영문)",
  "pc-txt": "Windows",
  csv: "macOS (CSV)",
};

/**
 * How precise the timestamps in each export actually are.
 *
 * Only the CSV export writes seconds; the three txt formats stop at the minute.
 * That is not a detail the reply-speed panel can ignore — on a txt export every
 * exchange inside the same minute reads as a zero-second gap, so half the
 * replies in a lively chat land on 0 and the median with them. The number is
 * real; it just cannot be reported as "0초".
 */
export const SOURCE_RESOLUTION_MS: Record<SourceFormat, number> = {
  android: 60_000,
  ios: 60_000,
  "ios-en": 60_000,
  "pc-txt": 60_000,
  csv: 1_000,
};

/**
 * What a message actually is. v1 had no such notion, so system lines were
 * either counted as speech (CSV) or crashed the parse (Android/iOS).
 */
export const Kind = {
  Text: 0,
  Photo: 1,
  Video: 2,
  Emoticon: 3,
  Voice: 4,
  File: 5,
  Link: 6,
  Map: 7,
  Gift: 8,
  Deleted: 9,
  /** Someone joined / left / was invited / was removed. */
  SystemMember: 10,
  /** Everything else the app itself wrote (notices, policy warnings, …). */
  SystemNotice: 11,
} as const;

export type Kind = (typeof Kind)[keyof typeof Kind];

/** Kinds that came from the app rather than from a person. */
export function isSystem(kind: number): boolean {
  return kind === Kind.SystemMember || kind === Kind.SystemNotice;
}

/** Kinds that carry no natural language and must not reach the tokenizer. */
export function isMedia(kind: number): boolean {
  return (
    kind === Kind.Photo ||
    kind === Kind.Video ||
    kind === Kind.Emoticon ||
    kind === Kind.Voice ||
    kind === Kind.File ||
    kind === Kind.Map ||
    kind === Kind.Gift ||
    kind === Kind.Deleted
  );
}

/** A message counted as human speech: has a speaker and (usually) words. */
export function isSpeech(kind: number): boolean {
  return !isSystem(kind);
}

/** One parsed line, before classification and columnarisation. */
export interface RawMessage {
  /** Epoch milliseconds, local time as written in the export. */
  ts: number;
  /** `null` for system lines that name no author. */
  speaker: string | null;
  text: string;
}

export interface ParseResult {
  format: SourceFormat;
  roomName: string | null;
  /** From the `저장한 날짜 :` header, when the export has one. */
  savedAt: number | null;
  messages: RawMessage[];
  /** Lines that looked like content but matched no anchor. Diagnostics only. */
  skippedLines: number;
}

/**
 * Column-oriented message store.
 *
 * v1 kept `chatroom[] → speaker[] → day[] → { chatTimes, keywordCounts }`,
 * which allocated an object per speaker per day and forced every chart to walk
 * the whole tree on each render. Columns let the analysis pass over typed
 * arrays and let the whole thing move between worker and window as transferables.
 */
export interface Corpus {
  roomId: string;
  roomName: string;
  format: SourceFormat;
  /** index → display name */
  speakers: string[];
  /** number of messages */
  n: number;
  /** epoch ms, ascending */
  ts: Float64Array;
  /** index into `speakers`; `NO_SPEAKER` for authorless system lines */
  speaker: Uint16Array;
  /** one of `Kind` */
  kind: Uint8Array;
  /** `n + 1` offsets into `text`; message i is text.slice(off[i], off[i+1]) */
  textOff: Uint32Array;
  /** every message body concatenated */
  text: string;
  /** parse-time diagnostics, surfaced in the UI when non-trivial */
  skippedLines: number;
}

/** Sentinel stored in `Corpus.speaker` for system lines with no author. */
export const NO_SPEAKER = 0xffff;

export function messageText(corpus: Corpus, i: number): string {
  return corpus.text.slice(corpus.textOff[i], corpus.textOff[i + 1]);
}
