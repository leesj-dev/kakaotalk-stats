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
        <Toast tone="error" onDismiss={dismissError}>
          {error}
        </Toast>
      )}
      {warning !== null && (
        <Toast tone="warning" onDismiss={dismissWarning}>
          {warning}
        </Toast>
      )}
    </div>
  );
}

function Toast({
  tone,
  children,
  onDismiss,
}: {
  tone: "error" | "warning";
  children: React.ReactNode;
  onDismiss: () => void;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={[
        "flex items-start gap-3 rounded-sm border px-4 py-3 text-[0.82rem] leading-relaxed shadow-lg shadow-black/5",
        tone === "error"
          ? "border-accent bg-accent-soft text-ink"
          : "border-rule-strong bg-paper-deep text-ink-2",
      ].join(" ")}
    >
      <p className="flex-1">{children}</p>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="닫기"
        className="-mr-1 -mt-1 shrink-0 p-1 text-ink-3 hover:text-ink"
      >
        <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
          <path
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            d="m4 4 8 8M12 4l-8 8"
          />
        </svg>
      </button>
    </div>
  );
}
