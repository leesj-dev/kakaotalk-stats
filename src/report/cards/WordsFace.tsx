import { formatCount } from "../../format";
import { fit, INNER, toneOf, type FaceProps } from "./layout";
import { Heading, Portrait } from "./parts";

/** The room's words by size, then what each person says and the others do not. */
export function WordsFace({ report, speakers, tone }: FaceProps) {
  const words = report.words!;
  const common = words.top;
  const max = common[0]?.count ?? 1;
  const sizeOf = (w: { word: string; count: number }) =>
    Math.min(fit(w.word, 132, INNER - 70), 28 + 104 * (w.count / max) ** 0.9);
  const own = speakers
    .slice(0, 5)
    .map((s) => ({
      s,
      words: (words.distinctive[s.index].length > 0 ? words.distinctive : words.topBySpeaker)[s.index]
        .slice(0, 3)
        .map((w) => w.word),
    }))
    .filter((r) => r.words.length > 0);
  const space = 660 - own.length * 58;
  // Set line by line, so that the card ends on a whole line rather than half a word.
  const lines: Array<typeof common> = [];
  let taken = 0;
  let left = 0;
  for (const [i, w] of common.entries()) {
    const width = (1000 / fit(w.word, 1000, 1000)) * sizeOf(w) + (i < 5 ? 48 : 0) + 20;
    if (lines.length === 0 || width > left) {
      const height = sizeOf(w) * 1.2;
      if (taken + height > space) break;
      taken += height;
      left = INNER + 20;
      lines.push([]);
    }
    lines[lines.length - 1].push(w);
    left -= width;
  }
  return (
    <>
      <Heading>자주 쓴 단어</Heading>
      <div className="mt-5">
        {lines.map((line, l) => (
          <p key={l} className="flex items-baseline gap-5 whitespace-nowrap">
            {line.map((w) => (
              <span key={w.word} className="flex items-baseline gap-1.5">
                <span className="font-extrabold leading-[1.2] tracking-[-0.045em]" style={{ fontSize: sizeOf(w) }}>
                  {w.word}
                </span>
                {common.indexOf(w) < 5 && (
                  <span className={`text-[18px] ${toneOf(tone).soft}`}>{formatCount(w.count)}</span>
                )}
              </span>
            ))}
          </p>
        ))}
      </div>

      <p className="mb-4 mt-auto pt-6 text-[25px] font-extrabold tracking-[-0.02em]">그 사람이 유난히 자주 쓴 말</p>
      <ul className="space-y-3">
        {own.map(({ s, words: list }) => (
          <li key={s.index} className="flex items-center gap-3.5">
            <Portrait name={report.speakers[s.index]} color={s.color} size={46} />
            <p
              className={`min-w-0 truncate rounded-[5px_22px_22px_22px] px-5 py-2.5 text-[23px] font-bold ${toneOf(tone).inset}`}
            >
              {list.join(", ")}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
