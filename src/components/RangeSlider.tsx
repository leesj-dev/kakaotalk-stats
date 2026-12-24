import { Slider } from "@base-ui/react/slider";

/** Two thumbs over one track, which may be dragged past each other. */
export function RangeSlider({
  min,
  max,
  value,
  onChange,
  format,
}: {
  min: number;
  max: number;
  value: [number, number];
  onChange: (value: [number, number]) => void;
  format: (value: number) => string;
}) {
  return (
    <Slider.Root
      min={min}
      max={max}
      largeStep={30}
      value={value}
      onValueChange={([from, to]) => onChange([from, to])}
      thumbCollisionBehavior="swap"
    >
      <Slider.Control className="flex h-11 cursor-pointer touch-none select-none items-center px-3">
        <Slider.Track className="h-1.5 w-full rounded-full bg-paper-inset">
          <Slider.Indicator className="rounded-full bg-ink" />
          {[0, 1].map((thumb) => (
            <Slider.Thumb
              key={thumb}
              index={thumb}
              getAriaLabel={() => (thumb === 0 ? "시작" : "끝")}
              getAriaValueText={(_, v) => format(v)}
              className="size-6 rounded-full border-[5px] border-ink bg-paper outline-offset-2 outline-ink has-focus-visible:outline-2"
            />
          ))}
        </Slider.Track>
      </Slider.Control>
    </Slider.Root>
  );
}
