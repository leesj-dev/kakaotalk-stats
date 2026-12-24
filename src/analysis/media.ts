import { Kind, NO_SPEAKER, isSystem, messageText, type Corpus } from "../parser";
import { DayCursor, monthIndex } from "./dates";
import type { Range } from "./view";

export interface MediaTally {
  /** kind → messages across the range */
  total: Record<string, number>;
  /** kind → per-speaker messages */
  photo: Uint32Array;
  video: Uint32Array;
  emoticon: Uint32Array;
  voice: Uint32Array;
  file: Uint32Array;
  link: Uint32Array;
  /** Pictures rather than messages: `사진 3장` is one message and three of these. */
  photoItems: Uint32Array;
  videoItems: Uint32Array;
  items: { photo: number; video: number };
  /** The day with the most pictures; `null` without any. */
  photoDay: { day: number; count: number } | null;
  /** Most common first. */
  fileTypes: Array<{ label: string; count: number }>;
  /** Months with a deletion, in order. Never by person: a CSV names no author. */
  deletedByMonth: Array<{ month: number; count: number }>;
  system: number;
}

const FILE_TYPES: ReadonlyArray<[label: string, extensions: string]> = [
  ["PDF", "pdf"],
  ["한글", "hwp hwpx"],
  ["워드", "doc docx"],
  ["엑셀", "xls xlsx xlsm csv"],
  ["파워포인트", "ppt pptx"],
  ["소리", "mp3 m4a wav aac flac ogg wma aif aiff mid"],
  ["사진", "jpg jpeg png gif heic webp bmp tif tiff dng arw cr2 cr3 nef raw"],
  ["동영상", "mp4 mov mkv avi wmv webm m4v"],
  ["디자인", "ai psd svg eps indd fig sketch xd"],
  ["압축 파일", "zip 7z rar tar gz tgz egg alz"],
  ["글꼴", "ttf otf woff woff2 ttc"],
  ["텍스트", "txt md rtf"],
  ["코드", "py js ts tsx jsx html css json xml java c cpp h swift kt dart go rs rb php sh sql ipynb yml yaml"],
];
const TYPE_OF = new Map(FILE_TYPES.flatMap(([label, list]) => list.split(" ").map((ext) => [ext, label] as const)));

/** The size after the name, where an export writes one, is not part of it. */
const EXTENSION = /\.([a-z0-9]{1,6})(?:\s*\([^()]*\))?\s*$/i;

export function fileType(text: string): string {
  const ext = EXTENSION.exec(text)?.[1].toLowerCase();
  return (ext !== undefined && TYPE_OF.get(ext)) || "기타";
}

/** How many pictures one placeholder stands for: `사진 3장`, `3 photos`, `Photo`. */
export function itemCount(text: string): number {
  return Math.max(1, Number(/\d+/.exec(text)?.[0] ?? 1));
}

export function tallyMedia(
  corpus: Corpus,
  range: Range,
  speakerCount: number,
  excluded: ReadonlySet<number>,
): MediaTally {
  const perSpeaker = () => new Uint32Array(speakerCount);
  const photo = perSpeaker();
  const video = perSpeaker();
  const emoticon = perSpeaker();
  const voice = perSpeaker();
  const file = perSpeaker();
  const link = perSpeaker();
  const photoItems = perSpeaker();
  const videoItems = perSpeaker();
  const items = { photo: 0, video: 0 };
  const total: Record<string, number> = {
    photo: 0,
    video: 0,
    emoticon: 0,
    voice: 0,
    file: 0,
    link: 0,
    deleted: 0,
    map: 0,
    gift: 0,
  };
  const cursor = new DayCursor();
  const photoDays = new Map<number, number>();
  const types = new Map<string, number>();
  const deletedMonths = new Map<number, number>();
  let system = 0;

  for (let i = 0; i < corpus.n; i++) {
    const ts = corpus.ts[i];
    if (ts < range.from || ts > range.to) continue;
    const kind = corpus.kind[i];
    if (isSystem(kind)) {
      system++;
      continue;
    }
    // Some exports strip the author from a deleted message entirely, so the
    // per-speaker tallies have to tolerate the sentinel — writing at index
    // 65535 of a typed array is a silent no-op, which would hide the bug.
    const s = corpus.speaker[i] === NO_SPEAKER ? -1 : corpus.speaker[i];
    if (s >= 0 && excluded.has(s)) continue;
    const bump = (into: Uint32Array, by = 1) => {
      if (s >= 0) into[s] += by;
    };
    switch (kind) {
      case Kind.Photo: {
        const n = itemCount(messageText(corpus, i));
        bump(photo);
        bump(photoItems, n);
        total.photo++;
        items.photo += n;
        const day = cursor.dayIndex(ts);
        photoDays.set(day, (photoDays.get(day) ?? 0) + n);
        break;
      }
      case Kind.Video: {
        const n = itemCount(messageText(corpus, i));
        bump(video);
        bump(videoItems, n);
        total.video++;
        items.video += n;
        break;
      }
      case Kind.Emoticon:
        bump(emoticon);
        total.emoticon++;
        break;
      case Kind.Voice:
        bump(voice);
        total.voice++;
        break;
      case Kind.File: {
        const type = fileType(messageText(corpus, i));
        bump(file);
        total.file++;
        types.set(type, (types.get(type) ?? 0) + 1);
        break;
      }
      case Kind.Link:
        bump(link);
        total.link++;
        break;
      case Kind.Deleted: {
        // Hidden by the room's manager, not taken back by whoever wrote it.
        if (messageText(corpus, i).trim().startsWith("가려진")) break;
        const month = monthIndex(ts);
        total.deleted++;
        deletedMonths.set(month, (deletedMonths.get(month) ?? 0) + 1);
        break;
      }
      case Kind.Map:
        total.map++;
        break;
      case Kind.Gift:
        total.gift++;
        break;
      default:
        break;
    }
  }

  let photoDay: MediaTally["photoDay"] = null;
  for (const [day, count] of photoDays) {
    if (photoDay === null || count > photoDay.count) photoDay = { day, count };
  }

  return {
    total,
    photo,
    video,
    emoticon,
    voice,
    file,
    link,
    photoItems,
    videoItems,
    items,
    photoDay,
    // What could not be told apart goes last, however much of it there is.
    fileTypes: [...types]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => Number(a.label === "기타") - Number(b.label === "기타") || b.count - a.count),
    deletedByMonth: [...deletedMonths].map(([month, count]) => ({ month, count })).sort((a, b) => a.month - b.month),
    system,
  };
}
