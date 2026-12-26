import type { AwardedTitle, Report } from "../analysis";
import { seriesColor } from "../charts/palette";
import { Avatar } from "../components/Avatar";
import { titlesByPerson } from "./person";

/** Like the chat room: a name once, then everything that person has under it. */
export function TitleList({ report, titles }: { report: Report; titles: AwardedTitle[] }) {
  return (
    <ul className="-mb-6 gap-x-5 sm:columns-2">
      {titlesByPerson(titles).map(({ speaker, titles: own }) => (
        <li key={speaker} className="flex min-w-0 break-inside-avoid items-start gap-3 pb-6">
          <Avatar name={report.speakers[speaker]} color={seriesColor(report.slot[speaker])} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-ink-2">{report.speakers[speaker]}</p>
            <ul className="mt-1 flex flex-col items-start gap-1.5">
              {own.map((t, i) => (
                <li
                  key={t.id}
                  className={["max-w-full bg-paper-deep px-4 py-2.5", i === 0 ? "bubble" : "rounded-[1.15rem]"].join(
                    " ",
                  )}
                >
                  <strong className="mr-3 text-[1.0625rem] font-extrabold">{t.label}</strong>
                  <span className="text-[0.9375rem] text-ink-2">
                    {t.caption} {t.value}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </li>
      ))}
    </ul>
  );
}
