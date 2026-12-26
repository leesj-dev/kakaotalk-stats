import { useEffect, useRef, useState, type ReactNode } from "react";
import { exportNodeToPng } from "../../components/exportPng";
import { HEIGHT, toneOf, WIDTH, type Tone } from "./layout";

interface CardProps {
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
      <div
        className="relative overflow-hidden rounded-2xl ring-1 ring-rule [container-type:inline-size]"
        style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}
      >
        <div
          className="absolute left-0 top-0 origin-top-left"
          style={{ width: WIDTH, height: HEIGHT, transform: `scale(calc(100cqw / ${WIDTH}px))` }}
        >
          <div
            ref={face}
            data-card={name}
            className={`light flex flex-col overflow-hidden px-11 pb-9 pt-12 ${toneOf(tone).face}`}
            style={{ width: WIDTH, height: HEIGHT }}
          >
            <div className="flex min-h-0 flex-1 flex-col">{children}</div>
            <div className={`mt-7 flex shrink-0 justify-between gap-6 text-[18px] ${toneOf(tone).soft}`}>
              <span className="truncate">{foot[0]}</span>
              <span className="shrink-0">{foot[1]}</span>
            </div>
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={() => void save()}
        disabled={state === "working"}
        aria-label={`${name} 카드 저장`}
        className="btn mt-3 w-full"
      >
        {state === "working" ? "저장하는 중" : "이미지 저장"}
      </button>
      {state === "failed" && <p className="mt-2 text-sm text-danger">이미지를 저장하지 못했습니다.</p>}
    </li>
  );
}
