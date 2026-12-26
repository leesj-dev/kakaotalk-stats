import { Kind } from "./types";
import { isOwnMemberEvent, MEMBER_EVENT, MEMBER_EVENT_EN } from "./formats/common";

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
  ["메시지가 삭제되었습니다.", Kind.Deleted],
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
  ["Voice Memo", Kind.Voice],
  ["Audio", Kind.Voice],
  ["Live Talk", Kind.Voice],
  ["Let's VoiceTalk", Kind.Voice],
  ["Let's FaceTalk", Kind.Voice],
  ["The message has been deleted.", Kind.Deleted],
  ["This message has been deleted.", Kind.Deleted],
  ["Deleted message.", Kind.Deleted],
]);

/** English exports disagree with themselves: `Photo`, but `2 photos`. */
const PHOTO_N = /^(?:사진 \d+장|\d+ photos?|photos? \d+)$/i;
const VIDEO_N = /^(?:동영상 \d+개|\d+ videos?)$/i;
const FILE_LINE = /^(?:파일|File)\s*:\s*.+$/;
const MAP_LINE = /^(?:지도|위치|Map|Location)\s*:\s*/;
/** Whole placeholders only: `카톡 선물하기로 보낼게` is someone talking. */
const GIFT_LINE = /^(?:(?:카카오톡 )?선물하기$|.{0,20}선물이 도착|Gift(?:icon)? (?:sent|received))/;
const CALL_LINE =
  /^(?:보이스톡|페이스톡|그룹콜|라이브톡|음성메시지)(?: (?:해요|시작|종료|취소|부재중|거절|\d{1,2}:\d{2}(?::\d{2})?))+$/;
const CALL_LINE_EN =
  /^(?:Missed Call|(?:(?:Missed|Cancell?ed) )?Voice Call)$|^Live Talk (?:started|ended(?: \d{1,2}:\d{2}(?::\d{2})?)?)$/;
const PURE_LINK = /^\s*(?:https?:\/\/|www\.)\S+\s*$/i;

/** Anything that looks like a URL anywhere in a message. */
export const URL_PATTERN = /(?:https?:\/\/|www\.)[^\s<>"']+/gi;

/**
 * What the app says under somebody's name, each in full. A few telling words are
 * not enough: `방장이 바뀌면 좋겠습니다` and `오픈채팅방 링크 공유합니다` are people.
 */
const NOTICES: readonly RegExp[] = [
  /^(?:오픈)?채팅방 관리자가 (?:이 )?메시지를 가렸습니다\.?$/,
  /^운영정책을 위반한 메시지로 .*(?:있습니다|됩니다)\.?$/s,
  /^\S.{0,60}님이 (?:오픈)?채팅방을 개설(?:했|하였)습니다\.?$/,
  /^(?:\S.{0,60}님이 )?(?:새로운 )?공지가 등록되었습니다\.?$/,
  /^\S.{0,60}님이 방장이 되었습니다\.?$/,
  /^방장이 (?:\S.{0,60}님(?:으로|에서 \S.{0,60}님으로) )?변경되었습니다\.?$/,
  /^(?:The |A )?chat ?room administrator has hidden (?:the|this|a) message\.?$/i,
  /^(?:The|This) message has been hidden(?: by .{1,60})?\.?$/i,
  /^Notice registered\.?$/,
  /^\S.{0,60} has added the .{1,60} chatbot\.(?:\nChatbot service user guide)?$/,
  /^(?:저장한 날짜|Date Saved)\s*:/,
];

/**
 * Decide what a message is. `speaker === null` already means the export named
 * no author, which only happens for lines the app itself wrote.
 */
export function classify(text: string, speaker: string | null): number {
  const t = text.trim();

  if (speaker === null || speaker.trim() === "") {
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
  if (CALL_LINE.test(t) || CALL_LINE_EN.test(t)) return Kind.Voice;
  if (FILE_LINE.test(t)) return Kind.File;
  if (MAP_LINE.test(t)) return Kind.Map;
  if (PURE_LINK.test(t)) return Kind.Link;
  if (t.length < 40 && GIFT_LINE.test(t)) return Kind.Gift;

  // Some exports attribute member events to the acting user rather than
  // leaving the author blank. Only the author's own name in front makes it one:
  // anyone can say `민수님이 나갔습니다`.
  if (isOwnMemberEvent(t, speaker)) return Kind.SystemMember;
  if (t.length < 400 && NOTICES.some((notice) => notice.test(t))) return Kind.SystemNotice;

  return Kind.Text;
}

/** The message with its links taken out: a `?` in an address asks nothing. */
export function withoutLinks(text: string): string {
  return text.includes("www.") || text.includes("://") ? text.replace(URL_PATTERN, " ") : text;
}

/** Lowercased registrable-ish host for every link in a message. */
export function extractDomains(text: string): string[] {
  const found = text.match(URL_PATTERN);
  if (found === null) return [];
  const out: string[] = [];
  for (const raw of found) {
    const withScheme = /^https?:/i.test(raw) ? raw : `https://${raw}`;
    try {
      const host = new URL(withScheme).hostname.toLowerCase();
      out.push(host.startsWith("www.") ? host.slice(4) : host);
    } catch {
      // Not a parseable URL after all — a bare "www." run inside a word, say.
    }
  }
  return out;
}
