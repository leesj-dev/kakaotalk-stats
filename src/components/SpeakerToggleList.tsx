import type { SpeakerSummary } from "../worker/client";
import { Checkbox } from "./Checkbox";

/** The checkbox list shared by the pre-analysis picker and the filter bar. */
export function SpeakerToggleList({
  speakers,
  excluded,
  onChange,
  dense = false,
}: {
  speakers: SpeakerSummary[];
  excluded: Set<number>;
  onChange: (next: Set<number>) => void;
  dense?: boolean;
}) {
  const max = Math.max(1, ...speakers.map((s) => s.messages));

  const toggle = (index: number) => {
    const next = new Set(excluded);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    onChange(next);
  };

  return (
    <ul className={dense ? "" : "space-y-2"}>
      {speakers.map((speaker) => {
        const on = !excluded.has(speaker.index);
        return (
          <li key={speaker.index}>
            <label
              className={[
                "flex cursor-pointer items-center gap-3 transition-colors",
                dense ? "min-h-11 rounded-xl px-2 hover:bg-paper-deep" : "min-h-14 rounded-2xl bg-paper-deep px-5 hover:bg-paper-inset",
                on ? "" : "opacity-50",
              ].join(" ")}
            >
              <Checkbox checked={on} onChange={() => toggle(speaker.index)} />
              <span
                className={[
                  "min-w-0 flex-1 truncate",
                  dense ? "text-sm" : "font-semibold",
                ].join(" ")}
              >
                {speaker.name}
                {speaker.looksLikeBot && (
                  <span className="ml-2 text-[0.8125rem] font-normal text-ink-3">
                    봇으로 추정
                  </span>
                )}
              </span>

              {!dense && (
                <span className="hidden h-1.5 w-24 shrink-0 sm:block">
                  <span
                    className="block h-full rounded-full bg-mark-strong"
                    style={{ width: `${Math.max(2, (speaker.messages / max) * 100)}%` }}
                  />
                </span>
              )}

              <span
                className={[
                  "shrink-0 tabular-nums text-ink-3",
                  "text-sm",
                ].join(" ")}
              >
                {speaker.messages.toLocaleString("ko-KR")}
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}
