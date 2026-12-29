import { createContext, useContext, useState, type ReactNode, type RefObject } from "react";
import { exportNodeToPng } from "../components/exportPng";
import { Hint } from "../components/Hint";

/**
 * The room name every figure prefixes its exported filename with. Supplied once
 * by the report shell rather than threaded through forty call sites.
 */
const ExportNameContext = createContext<string | null>(null);

export function ExportNameProvider({ name, children }: { name: string; children: ReactNode }) {
  return <ExportNameContext.Provider value={name}>{children}</ExportNameContext.Provider>;
}

/** Saves one element as a picture. Absent where there is no room to name it after. */
export function SaveImage({
  target,
  title,
  className,
}: {
  target: RefObject<HTMLElement | null>;
  title: string;
  className: string;
}) {
  const prefix = useContext(ExportNameContext);
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");
  if (prefix === null) return null;

  const save = async () => {
    if (target.current === null) return;
    setState("saving");
    try {
      await exportNodeToPng(target.current, `${prefix} ${title}`);
      setState("idle");
    } catch {
      setState("failed");
    }
  };

  return (
    <span data-export-hide="true" className="flex items-center gap-2">
      {state === "failed" && (
        <span role="alert" className="text-sm">
          저장하지 못했습니다.
        </span>
      )}
      <Hint text="이미지로 저장">
        <button
          type="button"
          onClick={() => void save()}
          disabled={state === "saving"}
          aria-label={`${title} 이미지로 저장`}
          className={`grid size-9 place-items-center rounded-[0.9rem] transition-colors disabled:opacity-50 ${className}`}
        >
          <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
            <path
              fill="none"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M8 2v7m0 0L5.4 6.4M8 9l2.6-2.6M2.5 10v2.5a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1V10"
            />
          </svg>
        </button>
      </Hint>
    </span>
  );
}
