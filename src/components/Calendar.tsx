import type { ChangeEvent } from "react";
import { DayPicker, type DropdownProps, type PropsRange } from "react-day-picker";
import { ko } from "react-day-picker/locale";
import { Select } from "./Select";

const DAY =
  "grid size-full cursor-pointer place-items-center rounded-xl tabular-nums hover:bg-paper-deep disabled:cursor-default disabled:hover:bg-transparent";

const CLASS_NAMES = {
  months: "relative",
  month_caption: "flex h-11 items-center justify-center px-11",
  dropdowns: "flex items-center gap-1.5",
  // The bar spans the caption, so only its arrows may take the pointer.
  nav: "pointer-events-none absolute inset-x-0 top-0 z-10 flex h-11 items-center justify-between *:pointer-events-auto",
  button_previous: "grid size-11 place-items-center rounded-xl hover:bg-paper-deep aria-disabled:opacity-30",
  button_next: "grid size-11 place-items-center rounded-xl hover:bg-paper-deep aria-disabled:opacity-30",
  month_grid: "mt-1 w-full table-fixed border-collapse",
  weekday: "h-8 text-[0.8125rem] font-normal text-ink-3",
  day: "h-10 p-0 text-center text-sm",
  day_button: DAY,
  today: "font-extrabold underline underline-offset-4",
  outside: "text-ink-3",
  disabled: "text-ink-3 opacity-40",
  hidden: "invisible",
  range_start: "rounded-l-xl bg-paper-inset [&>button]:bg-ink [&>button]:text-paper",
  range_middle: "bg-paper-inset [&>button]:rounded-none",
  range_end: "rounded-r-xl bg-paper-inset [&>button]:bg-ink [&>button]:text-paper",
};

function Chevron({ orientation }: { orientation?: "up" | "down" | "left" | "right" }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={orientation === "left" ? "m10 4-4 4 4 4" : "m6 4 4 4-4 4"} />
    </svg>
  );
}

/** The month and year pickers, drawn as the app's own list instead of the browser's. */
function Dropdown({ options, value, onChange, "aria-label": label = "" }: DropdownProps) {
  return (
    <Select
      label={label}
      options={options ?? []}
      value={Number(value)}
      // The picker only reads the value off the event.
      onChange={(next) => onChange?.({ target: { value: String(next) } } as ChangeEvent<HTMLSelectElement>)}
    />
  );
}

/** A range of days in one month grid. The caller decides what a click means. */
export function Calendar(
  props: Omit<PropsRange, "mode"> & {
    month: Date;
    onMonthChange: (month: Date) => void;
    startMonth: Date;
    endMonth: Date;
    disabled: Array<{ before: Date } | { after: Date }>;
  },
) {
  return (
    <DayPicker
      {...props}
      mode="range"
      locale={ko}
      captionLayout="dropdown"
      fixedWeeks
      showOutsideDays={false}
      classNames={CLASS_NAMES}
      components={{ Chevron, Dropdown }}
    />
  );
}
