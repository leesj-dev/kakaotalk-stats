/** The dot that ties a name to its colour in a chart. */
export function Swatch({ color, small = false }: { color: string; small?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`${small ? "size-2" : "size-2.5"} shrink-0 rounded-[3px]`}
      style={{ background: color }}
    />
  );
}
