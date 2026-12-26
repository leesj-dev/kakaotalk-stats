import type { Report } from "../../analysis";
import type { SpeakerView } from "../useSpeakers";

export const WIDTH = 540;
export const HEIGHT = 960;
/** Side margins, and what they leave for content. */
export const INNER = WIDTH - 88;

/** `light` pins the colours whatever theme the page is in. */
const TONES = {
  now: { face: "bg-now text-now-ink", soft: "text-now-ink-2", inset: "bg-[#f3cf2f]" },
  paper: { face: "bg-white text-now-ink", soft: "text-[#59616a]", inset: "bg-[#f1f3f5]" },
  ink: { face: "bg-now-ink text-white", soft: "text-[#c3c8ce]", inset: "bg-[#2c3136]" },
} as const;

export type Tone = keyof typeof TONES;
export const toneOf = (tone: Tone) => TONES[tone];

/** Shrinks a headline to the card's width, since a word can be 2 letters or 12. */
export const fit = (text: string, max: number, width = INNER) => {
  const ems = [...text].reduce((w, c) => w + (/[ㄱ-힣]/.test(c) ? 0.92 : /[,.\s]/.test(c) ? 0.3 : 0.62), 0);
  return Math.min(max, Math.floor(width / Math.max(ems, 0.1)));
};

/** What every card's contents are drawn from. */
export interface FaceProps {
  report: Report;
  speakers: SpeakerView[];
  room: string;
  /** the period in words */
  when: string;
  tone: Tone;
}
