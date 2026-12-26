import { TEXT_EMOTICON } from "./tokenize";

/** Flags are pairs of regional indicators, which are not pictographic. */
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
const NOT_EMOJI = /^[©®™]/;
/** Variation selectors 15/16 — the "text vs emoji presentation" markers. */
const VARIATION = /[︎️]/g;

/**
 * `✅` and `✅️` are the same emoji with and without the presentation
 * selector, and KakaoTalk emits both. Keying on the raw grapheme listed them
 * as two separate entries in the ranking.
 */
function emojiKey(segment: string): string {
  const stripped = segment.replace(VARIATION, "");
  return stripped === "" ? segment : stripped;
}

/** Every emoji and text emoticon in a message, repeats included. */
export function emojiIn(text: string): string[] {
  const found = Array.from(text.matchAll(TEXT_EMOTICON), ([name]) => name);
  if (!EMOJI.test(text)) return found;
  // Segment by grapheme so a ZWJ sequence (👩‍👩‍👧) counts as one emoji.
  const segmenter = getSegmenter();
  if (segmenter !== null) {
    for (const { segment } of segmenter.segment(text)) {
      if (EMOJI.test(segment) && !NOT_EMOJI.test(segment)) found.push(emojiKey(segment));
    }
    return found;
  }
  for (const ch of text) {
    if (EMOJI.test(ch) && !NOT_EMOJI.test(ch)) found.push(emojiKey(ch));
  }
  return found;
}

let segmenterCache: Intl.Segmenter | null | undefined;
function getSegmenter(): Intl.Segmenter | null {
  if (segmenterCache === undefined) {
    segmenterCache =
      typeof Intl !== "undefined" && "Segmenter" in Intl
        ? new Intl.Segmenter("ko", { granularity: "grapheme" })
        : null;
  }
  return segmenterCache;
}
