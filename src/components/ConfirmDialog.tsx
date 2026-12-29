import { AlertDialog as Base } from "@base-ui/react/alert-dialog";
import type { ComponentProps } from "react";

/** A button that asks before it does something that cannot be taken back. */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  onConfirm,
  ...trigger
}: {
  title: string;
  description?: string;
  confirmLabel: string;
  onConfirm: () => void;
} & Omit<ComponentProps<typeof Base.Trigger>, "title">) {
  return (
    <Base.Root>
      <Base.Trigger {...trigger} />
      <Base.Portal>
        <Base.Backdrop className="fixed inset-0 z-50 bg-black/45 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none" />
        <Base.Popup className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border border-rule bg-paper p-6 text-ink shadow-xl shadow-black/20 outline-none transition-[opacity,scale] duration-150 ease-out data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-none">
          <Base.Title className="text-lg font-extrabold">{title}</Base.Title>
          {description !== undefined && (
            <Base.Description className="mt-2 text-[0.9375rem] text-ink-2">{description}</Base.Description>
          )}
          <div className="mt-6 flex justify-end gap-2">
            <Base.Close className="btn">취소</Base.Close>
            <Base.Close onClick={onConfirm} className="btn text-danger">
              {confirmLabel}
            </Base.Close>
          </div>
        </Base.Popup>
      </Base.Portal>
    </Base.Root>
  );
}
