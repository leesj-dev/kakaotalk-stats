import type { SpeakerSummary } from "../worker/client";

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
    <ul className={dense ? "space-y-0.5" : "space-y-px overflow-hidden rounded-sm bg-rule"}>
      {speakers.map((speaker) => {
        const on = !excluded.has(speaker.index);
        return (
          <li key={speaker.index} className={dense ? "" : "bg-paper"}>
            <label
              className={[
                "flex cursor-pointer items-center gap-3 transition-colors",
                dense ? "px-2 py-1.5 rounded-sm hover:bg-paper-deep" : "px-4 py-3 hover:bg-paper-deep/60",
                on ? "" : "opacity-45",
              ].join(" ")}
            >
              <input
                type="checkbox"
                checked={on}
                onChange={() => toggle(speaker.index)}
                className="size-4 shrink-0 accent-[var(--c-accent)]"
              />
              <span
                className={[
                  "min-w-0 flex-1 truncate",
                  dense ? "text-[0.78rem]" : "text-[0.9rem] font-medium",
                ].join(" ")}
              >
                {speaker.name}
                {speaker.looksLikeBot && (
                  <span className="ml-2 rounded-full border border-rule-strong px-1.5 py-px text-[0.62rem] font-normal text-ink-3">
                    봇?
                  </span>
                )}
              </span>

              {!dense && (
                <span className="hidden h-1.5 w-24 shrink-0 sm:block">
                  <span
                    className="block h-full rounded-r-[2px] bg-ink-3"
                    style={{ width: `${Math.max(2, (speaker.messages / max) * 100)}%` }}
                  />
                </span>
              )}

              <span
                className={[
                  "shrink-0 tabular-nums text-ink-3",
                  dense ? "text-[0.7rem]" : "text-[0.78rem]",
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
