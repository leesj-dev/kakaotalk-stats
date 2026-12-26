import type { ReactNode } from "react";
import { useSession } from "../store/session";

/** Errors and soft warnings, stacked bottom-left so they never cover a chart. */
export function Notice() {
  const error = useSession((s) => s.error);
  const warning = useSession((s) => s.warning);
  const dismissError = useSession((s) => s.dismissError);
  const dismissWarning = useSession((s) => s.dismissWarning);

  if (error === null && warning === null) return null;

  return (
    <div className="fixed inset-x-4 bottom-4 z-50 flex flex-col gap-2 sm:inset-x-auto sm:left-8 sm:max-w-sm">
      {error !== null && (
        <Toast role="alert" onDismiss={dismissError}>
          {error}
        </Toast>
      )}
      {warning !== null && (
        <Toast role="status" onDismiss={dismissWarning}>
          {warning}
        </Toast>
      )}
    </div>
  );
}

function Toast({
  role,
  children,
  onDismiss,
}: {
  role: "alert" | "status";
  children: ReactNode;
  onDismiss: () => void;
}) {
  return (
    <div
      role={role}
      className="flex items-start gap-2 rounded-2xl bg-ink py-2 pl-5 pr-2 text-[0.9375rem] leading-relaxed text-paper shadow-lg shadow-black/15"
    >
      <p className="flex-1 py-2">{children}</p>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="닫기"
        className="grid size-11 shrink-0 place-items-center rounded-xl focus-visible:outline-paper"
      >
        <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
          <path fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" d="m4 4 8 8M12 4l-8 8" />
        </svg>
      </button>
    </div>
  );
}
