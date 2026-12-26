/**
 * One choice out of a few that are the same kind of thing. Equal widths, one
 * raised. The corners follow the bubbles, less the padding on the inside.
 */
export function Segmented({
  label,
  options,
  active,
  onChange,
  small = false,
}: {
  label: string;
  options: string[];
  /** −1 when none of them applies. */
  active: number;
  onChange: (index: number) => void;
  small?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={[
        "grid auto-cols-fr grid-flow-col bg-paper-deep",
        small ? "rounded-[1.05rem] p-[3px]" : "rounded-[1.15rem] p-1",
      ].join(" ")}
    >
      {options.map((option, i) => (
        <button
          key={option}
          type="button"
          aria-pressed={i === active}
          onClick={() => onChange(i)}
          className={[
            "whitespace-nowrap font-semibold transition-colors",
            small
              ? "min-h-8 rounded-[0.875rem] px-3 text-[0.8125rem]"
              : "min-h-9 rounded-[0.9rem] px-1.5 sm:min-w-16 sm:px-3.5 text-sm",
            i === active ? "bg-raised text-ink shadow-[0_1px_3px_rgb(25_28_32/0.16)]" : "text-ink-3 hover:text-ink",
          ].join(" ")}
        >
          {option}
        </button>
      ))}
    </div>
  );
}
