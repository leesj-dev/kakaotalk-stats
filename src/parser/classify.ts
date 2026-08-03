import { Kind } from "./types";
import { MEMBER_EVENT, MEMBER_EVENT_EN } from "./formats/common";

/**
 * Placeholders KakaoTalk writes in place of non-text content, in both the
 * Korean and the English UI. Matched against the WHOLE message — v1 matched
 * these as tokens anywhere in the text, so "사진 어때여" counted as a shared
 * photo while "사진 3장" did not.
 */
const EXACT: ReadonlyMap<string, number> = new Map<string, number>([
  // 한국어
  ["사진", Kind.Photo],
  ["동영상", Kind.Video],
  ["이모티콘", Kind.Emoticon],
  ["(이모티콘)", Kind.Emoticon],
  ["음성메시지", Kind.Voice],
  ["보이스톡 해요", Kind.Voice],
  ["페이스톡 해요", Kind.Voice],
  ["삭제된 메시지입니다.", Kind.Deleted],
  ["삭제된 메시지입니다", Kind.Deleted],
  ["가려진 메시지입니다.", Kind.Deleted],
  // English
  ["Photo", Kind.Photo],
  ["Photos", Kind.Photo],
  ["Video", Kind.Video],
  ["Videos", Kind.Video],
  ["Emoticon", Kind.Emoticon],
  ["Emoticons", Kind.Emoticon],
  ["Sticker", Kind.Emoticon],
  ["Voice Note", Kind.Voice],
  ["Voice Message", Kind.Voice],
  ["Audio", Kind.Voice],
  ["Let's VoiceTalk", Kind.Voice],
  ["Let's FaceTalk", Kind.Voice],
  ["The message has been deleted.", Kind.Deleted],
  ["This message has been deleted.", Kind.Deleted],
  ["Deleted message.", Kind.Deleted],
]);

const PHOTO_N = /^(?:사진 \d+장|\d+ Photos?|Photos? \d+)$/;
const VIDEO_N = /^(?:동영상 \d+개|\d+ Videos?)$/;
const FILE_LINE = /^(?:파일|File)\s*:\s*.+$/;
const MAP_LINE = /^(?:지도|위치|Map|Location)\s*:\s*/;
const GIFT_LINE = /(?:선물이 도착|선물하기|기프티콘|Gift(?:icon)? )/;
const PURE_LINK = /^\s*(?:https?:\/\/|www\.)\S+\s*$/i;

/** Anything that looks like a URL anywhere in a message. */
export const URL_PATTERN = /(?:https?:\/\/|www\.)[^\s<>"']+/gi;

const NOTICE_HINTS = [
  "채팅방 관리자",
  "운영정책",
  "방장이",
  "공지가 등록",
  "공지사항이",
  "채팅방을 개설",
  "오픈채팅방",
  "메시지를 가렸",
  "저장한 날짜",
  "Date Saved",
  "chat room administrator",
  "operational policy",
  "has been hidden",
  "Notice registered",
];

/**
 * Decide what a message is. `speaker === null` already means the export named
 * no author, which only happens for lines the app itself wrote.
 */
export function classify(text: string, speaker: string | null): number {
  const t = text.trim();

  if (speaker === null) {
    return MEMBER_EVENT.test(t) || MEMBER_EVENT_EN.test(t)
      ? Kind.SystemMember
      : EXACT.get(t) === Kind.Deleted
        ? Kind.Deleted
        : Kind.SystemNotice;
  }

  const exact = EXACT.get(t);
  if (exact !== undefined) return exact;

  if (PHOTO_N.test(t)) return Kind.Photo;
  if (VIDEO_N.test(t)) return Kind.Video;
  if (FILE_LINE.test(t)) return Kind.File;
  if (MAP_LINE.test(t)) return Kind.Map;
  if (PURE_LINK.test(t)) return Kind.Link;
  if (t.length < 40 && GIFT_LINE.test(t)) return Kind.Gift;

  // Some exports attribute member events to the acting user rather than
  // leaving the author blank, so re-check the shape before trusting it as speech.
  if (t.length < 140 && MEMBER_EVENT.test(t)) return Kind.SystemMember;
  if (t.length < 140 && NOTICE_HINTS.some((h) => t.includes(h))) return Kind.SystemNotice;

  return Kind.Text;
}

/** Lowercased registrable-ish host for every link in a message. */
export function extractDomains(text: string): string[] {
  const found = text.match(URL_PATTERN);
  if (found === null) return [];
  const out: string[] = [];
  for (const raw of found) {
    const withScheme = raw.startsWith("http") ? raw : `https://${raw}`;
    try {
      const host = new URL(withScheme).hostname.toLowerCase();
      out.push(host.startsWith("www.") ? host.slice(4) : host);
    } catch {
      // Not a parseable URL after all — a bare "www." run inside a word, say.
    }
  }
  return out;
}
