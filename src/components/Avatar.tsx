/** Stands beside a printed name, so it is decoration to a screen reader. */
export function Avatar({ name, color }: { name: string; color: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-[2.6rem] shrink-0 place-items-center rounded-2xl font-semibold text-white"
      style={{ background: color }}
    >
      {[...name.trim()][0] ?? ""}
    </span>
  );
}
