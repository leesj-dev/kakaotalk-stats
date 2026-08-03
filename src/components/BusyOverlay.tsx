import { useSession } from "../store/session";

/**
 * Shown while the worker chews. It can animate honestly because the work is not
 * on this thread — v1's spinner froze along with everything else.
 */
export function BusyOverlay() {
  const busy = useSession((s) => s.busy);
  if (busy === null) return null;

  const pct = busy.total > 1 ? Math.round((busy.done / busy.total) * 100) : null;

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-paper/88 backdrop-blur-sm"
      role="status"
      aria-live="polite"
    >
      <div className="w-full max-w-xs px-8 text-center">
        <p className="kicker">분석 중</p>
        <p className="display mt-4 text-[1.6rem]">{busy.stage}</p>
        <div className="mt-6 h-px w-full overflow-hidden bg-rule">
          <div
            className="h-full bg-accent transition-[width] duration-300"
            style={{ width: pct === null ? "35%" : `${pct}%` }}
          />
        </div>
        <p className="mt-3 text-[0.72rem] tabular-nums text-ink-3">
          {pct === null ? "잠시만요" : `${pct}%`}
        </p>
      </div>
    </div>
  );
}
