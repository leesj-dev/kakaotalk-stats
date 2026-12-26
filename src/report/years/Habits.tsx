import { titleFloor, type YearsReport } from "../../analysis";
import { Figure } from "../../charts/Figure";
import { seriesColor } from "../../charts/palette";
import { Avatar } from "../../components/Avatar";
import { formatShare, MEASURES, type Measure } from "../measures";

const HABITS_SHOWN = 4;
/** Below this many messages a rate moves on its own. */
const HABIT_FLOOR = 100;
/** Counts have their own chart; these are how each person talks. */
const HABIT_MEASURES = MEASURES.filter((m) => m.key !== "messages" && m.key !== "days");

const isShare = (m: Measure) => m.format === formatShare;

/** What changed most in the way each person talks. */
export function Habits({ data, people }: { data: YearsReport; people: number[] }) {
  const { before, after } = data;
  const floor = Math.max(HABIT_FLOOR, titleFloor(before.overview.messages), titleFloor(after.overview.messages));
  const rows = people
    .filter((s) => before.traits[s].messages >= floor && after.traits[s].messages >= floor)
    .map((s) => ({
      s,
      changes: HABIT_MEASURES.map((m) => {
        const [a, b] = [m.get(before, before.traits[s]), m.get(after, after.traits[s])];
        // A habit that appeared or vanished is a change too, so zero gets a floor.
        const least = isShare(m) ? 0.005 : Number.EPSILON;
        return { m, a, b, size: Math.abs(Math.log((b + least) / (a + least))) };
      })
        // Large enough to notice, and still different once rounded for print.
        .filter(
          ({ m, a, b, size }) => Number.isFinite(size) && size >= 0.15 && m.format(a, before) !== m.format(b, after),
        )
        .filter(({ m, a, b }) => !isShare(m) || Math.max(a, b) >= 0.02)
        .sort((x, y) => y.size - x.size)
        .slice(0, HABITS_SHOWN),
    }))
    .filter((r) => r.changes.length > 0);
  if (rows.length === 0) return null;

  return (
    <Figure title="말투의 변화">
      <ul className="grid gap-4 lg:grid-cols-2">
        {rows.map(({ s, changes }) => (
          <li key={s} className="min-w-0 rounded-3xl bg-paper-deep p-5 sm:p-6">
            <div className="mb-4 flex items-center gap-3">
              <Avatar name={after.speakers[s]} color={seriesColor(after.slot[s])} />
              <p className="min-w-0 truncate text-lg font-extrabold">{after.speakers[s]}</p>
            </div>
            <dl className="space-y-2 text-[0.9375rem]">
              {changes.map(({ m, a, b }) => (
                <div key={m.key} className="flex items-baseline justify-between gap-4">
                  <dt className="min-w-0 truncate text-ink-2">{m.label}</dt>
                  <dd className="tnum shrink-0 whitespace-nowrap">
                    <span className="text-ink-3">{m.format(a, before)}</span>
                    <span aria-hidden="true" className="mx-2 text-ink-3">
                      →
                    </span>
                    <strong>{m.format(b, after)}</strong>
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </Figure>
  );
}
