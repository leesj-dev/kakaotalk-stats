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
    <div className="fixed inset-0 z-50 grid place-items-center bg-paper/90" role="status" aria-live="polite">
      <div className="w-full max-w-xs px-8 text-center">
        <p className="display text-2xl">{busy.stage}</p>
        <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-paper-deep">
          <div
            className="h-full rounded-full bg-now transition-[width] duration-300"
            style={{ width: pct === null ? "35%" : `${pct}%` }}
          />
        </div>
        <p className="tnum mt-3 h-5 text-sm text-ink-3">{pct !== null && `${pct}%`}</p>
      </div>
    </div>
  );
}
