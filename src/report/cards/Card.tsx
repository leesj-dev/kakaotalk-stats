import { useEffect, useRef, useState, type ReactNode } from "react";
import { exportNodeToPng } from "../../components/exportPng";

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

export interface CardProps {
  name: string;
  file: string;
  tone: Tone;
  /** Printed along the bottom, so a picture passed on still says what it is of. */
  foot: [string, string];
  children: ReactNode;
  /** Hands the save function up, for saving them all at once. */
  register?: (name: string, save: (() => Promise<void>) | null) => void;
}

/**
 * Laid out at its real size and scaled down for the preview, so what is saved
 * is what was shown.
 */
export function Card({ name, file, tone, foot, children, register }: CardProps) {
  const face = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "working" | "failed">("idle");

  const save = async () => {
    if (face.current === null) return;
    setState("working");
    try {
      await exportNodeToPng(face.current, file, { width: WIDTH, height: HEIGHT });
      setState("idle");
    } catch {
      setState("failed");
    }
  };

  const latest = useRef(save);
  useEffect(() => {
    latest.current = save;
  });
  useEffect(() => {
    register?.(name, () => latest.current());
    return () => register?.(name, null);
  }, [name, register]);

  return (
    <li className="min-w-0">
      <div className="relative overflow-hidden rounded-2xl ring-1 ring-rule [container-type:inline-size]" style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}>
        <div className="absolute left-0 top-0 origin-top-left" style={{ width: WIDTH, height: HEIGHT, transform: `scale(calc(100cqw / ${WIDTH}px))` }}>
          <div
            ref={face}
            data-card={name}
            className={`light flex flex-col overflow-hidden px-11 pb-9 pt-12 ${TONES[tone].face}`}
            style={{ width: WIDTH, height: HEIGHT }}
          >
            <div className="flex min-h-0 flex-1 flex-col">{children}</div>
            <div className={`mt-7 flex shrink-0 justify-between gap-6 text-[18px] ${TONES[tone].soft}`}>
              <span className="truncate">{foot[0]}</span>
              <span className="shrink-0">{foot[1]}</span>
            </div>
          </div>
        </div>
      </div>
      <button type="button" onClick={() => void save()} disabled={state === "working"} aria-label={`${name} 카드 저장`} className="btn mt-3 w-full">
        {state === "working" ? "저장하는 중" : "이미지 저장"}
      </button>
      {state === "failed" && <p className="mt-2 text-sm text-danger">이미지를 저장하지 못했습니다.</p>}
    </li>
  );
}

export function Heading({ children }: { children: ReactNode }) {
  return <p className="text-[34px] font-extrabold leading-tight tracking-[-0.03em]">{children}</p>;
}

/** A face with a name beside it, in the person's colour. */
export function Face({ name, color, size = 52 }: { name: string; color: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="grid shrink-0 place-items-center font-bold text-white"
      style={{ width: size, height: size, borderRadius: size * 0.38, fontSize: size * 0.42, background: color }}
    >
      {[...name.trim()][0] ?? ""}
    </span>
  );
}
