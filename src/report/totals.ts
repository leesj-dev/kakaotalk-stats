import type { Report } from "../analysis";

/** How many ㅋ and ㅎ the room typed. */
export const laughterLetters = ({ words }: Report) => words?.laughter.reduce((n, l) => n + l.letters, 0) ?? 0;

/** Photos and videos, counting every one of an album. */
export const pictureCount = ({ media }: Report) => media.items.photo + media.items.video;
