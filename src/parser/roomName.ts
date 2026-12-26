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
