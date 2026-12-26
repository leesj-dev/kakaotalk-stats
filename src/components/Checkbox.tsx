import { Checkbox as Base } from "@base-ui/react/checkbox";

/** Goes inside a `<label>`, which names it and widens what can be pressed. */
export function Checkbox({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <Base.Root
      checked={checked}
      onCheckedChange={onChange}
      className="grid size-5 shrink-0 place-items-center rounded-md border-2 border-mark-strong text-paper transition-colors data-checked:border-ink data-checked:bg-ink"
    >
      <Base.Indicator>
        <svg
          viewBox="0 0 16 16"
          className="block size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m3.5 8.5 3 3 6-7" />
        </svg>
      </Base.Indicator>
    </Base.Root>
  );
}
