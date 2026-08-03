import { useState } from "react";
import { exportNodeToPng } from "./exportPng";

/** Saves one named element as a PNG. Used for the report's summary card. */
export function ExportButton({ targetId, filename }: { targetId: string; filename: string }) {
  const [state, setState] = useState<"idle" | "working" | "failed">("idle");

  const save = async () => {
    const node = document.getElementById(targetId);
    if (node === null) return;
    setState("working");
    try {
      await exportNodeToPng(node, filename);
      setState("idle");
    } catch {
      setState("failed");
    }
  };

  return (
    <div
      data-export-hide="true"
      className="flex items-center gap-3"
    >
      <button
        type="button"
        onClick={() => void save()}
        disabled={state === "working"}
        className="rounded-sm border border-ink px-4 py-2 text-[0.8rem] font-medium transition-colors hover:bg-ink hover:text-paper disabled:opacity-50"
      >
        {state === "working" ? "그리는 중…" : "이미지로 저장"}
      </button>
      {state === "failed" && <span className="text-[0.75rem] text-accent">저장하지 못했습니다.</span>}
    </div>
  );
}
