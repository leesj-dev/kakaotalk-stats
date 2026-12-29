import { Select as Base } from "@base-ui/react/select";
import { PANEL } from "./Popover";

/** One value out of a list too long to lay out as a `Segmented`. */
export function Select<Value extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ value: Value; label: string; disabled?: boolean }>;
  value: Value;
  onChange: (value: Value) => void;
}) {
  return (
    <Base.Root items={options} value={value} onValueChange={(next) => next !== null && onChange(next)} modal={false}>
      <Base.Trigger
        aria-label={label}
        className="flex min-h-11 min-w-0 max-w-full cursor-pointer items-center gap-2 rounded-[1.15rem] bg-paper-deep pl-4 pr-3 font-semibold transition-colors hover:bg-paper-inset data-popup-open:bg-paper-inset"
      >
        <Base.Value className="min-w-0 truncate" />
        <Base.Icon className="shrink-0 text-ink-3 transition-transform duration-150 data-popup-open:rotate-180">
          <svg
            viewBox="0 0 16 16"
            className="block size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m4 6 4 4 4-4" />
          </svg>
        </Base.Icon>
      </Base.Trigger>
      <Base.Portal>
        <Base.Positioner
          sideOffset={8}
          align="start"
          collisionPadding={16}
          alignItemWithTrigger={false}
          className="z-40 outline-none"
        >
          <Base.Popup className={`${PANEL} min-w-(--anchor-width) max-w-(--available-width) p-1.5`}>
            <Base.List className="max-h-[min(20rem,calc(var(--available-height)-1rem))] overflow-y-auto overscroll-contain outline-none">
              {options.map((o) => (
                <Base.Item
                  key={o.value}
                  value={o.value}
                  disabled={o.disabled}
                  className="flex min-h-10 cursor-pointer select-none items-center gap-3 rounded-xl pl-3 pr-2.5 text-[0.9375rem] text-ink-2 outline-none data-highlighted:bg-paper-deep data-highlighted:text-ink data-selected:font-semibold data-selected:text-ink data-disabled:cursor-default data-disabled:opacity-40"
                >
                  <Base.ItemText className="min-w-0 flex-1 truncate">{o.label}</Base.ItemText>
                  <span className="size-4 shrink-0">
                    <Base.ItemIndicator>
                      <svg
                        viewBox="0 0 16 16"
                        className="block size-4"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="m3.5 8.5 3 3 6-7" />
                      </svg>
                    </Base.ItemIndicator>
                  </span>
                </Base.Item>
              ))}
            </Base.List>
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}
