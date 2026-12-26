import { seriesColor } from "../../charts/palette";
import { titlesByPerson, titlesUpTo } from "../person";
import { toneOf, type FaceProps } from "./layout";
import { Heading, Portrait } from "./parts";

export function TitlesFace({ report, tone }: FaceProps) {
  const titles = titlesUpTo(report, 7);
  return (
    <>
      <Heading>칭호 수여식</Heading>
      <ul className="mt-7 flex flex-1 flex-col justify-between">
        {titlesByPerson(titles).map(({ speaker, titles: own }) => (
          <li key={speaker} className="flex items-start gap-4">
            <Portrait name={report.speakers[speaker]} color={seriesColor(report.slot[speaker])} size={58} />
            <div className="min-w-0">
              <p className={`truncate text-[19px] ${toneOf(tone).soft}`}>{report.speakers[speaker]}</p>
              {own.map((t, i) => (
                <p
                  key={t.id}
                  className={[
                    "flex w-fit max-w-full items-baseline gap-3 bg-white px-5 py-2.5 text-now-ink",
                    i === 0 ? "mt-1 rounded-[5px_24px_24px_24px]" : "mt-2 rounded-[24px]",
                  ].join(" ")}
                >
                  <strong className="shrink-0 text-[27px] font-extrabold tracking-[-0.02em]">{t.label}</strong>
                  <span className="truncate text-[18px] text-[#59616a]">
                    {t.caption} {t.value}
                  </span>
                </p>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
