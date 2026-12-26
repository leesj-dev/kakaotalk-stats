import { formatCount, formatPercent } from "../../format";
import { HEIGHT, type FaceProps } from "./layout";
import { Heading } from "./parts";

/** A chat room in which each person's bubble is as tall as their share of it. */
export function ShareFace({ report, speakers }: FaceProps) {
  const total = report.overview.messages;
  const rest =
    report.traits.reduce((n, t) => n + t.messages, 0) -
    speakers.reduce((n, s) => n + report.traits[s.index].messages, 0);
  const others = report.overview.speakers - speakers.length;
  const rows = speakers.map((s) => ({
    key: s.index,
    name: report.speakers[s.index],
    n: report.traits[s.index].messages,
    color: s.color,
  }));
  if (rest > 0) rows.push({ key: -1, name: `그 외 ${others}명`, n: rest, color: "var(--c-s-other)" });

  const GAP = 10;
  const LEAST = 58;
  const room = HEIGHT - 222 - GAP * (rows.length - 1);
  // Whoever is under the smallest readable height gets it; the rest share what is left.
  const small = rows.filter((r) => (r.n / total) * room < LEAST);
  const big = total - small.reduce((n, r) => n + r.n, 0);
  const heightOf = (n: number) =>
    (n / total) * room < LEAST ? LEAST : Math.max(LEAST, (n / Math.max(1, big)) * (room - small.length * LEAST));

  return (
    <>
      <Heading>누가 많이 말했나</Heading>
      <div className="mt-8 flex flex-col" style={{ gap: GAP }}>
        {rows.map((r, i) => {
          const h = heightOf(r.n);
          const right = i % 2 === 1;
          const roomy = h >= 128;
          return (
            <div
              key={r.key}
              className={[
                "flex justify-between text-white",
                right ? "self-end" : "self-start",
                roomy ? "flex-col px-7 py-5" : "items-center px-7",
              ].join(" ")}
              style={{
                width: "88%",
                height: h,
                background: r.color,
                borderRadius: right ? "30px 30px 6px 30px" : "6px 30px 30px 30px",
              }}
            >
              <span className={`truncate text-[27px] font-extrabold ${roomy ? "shrink-0 leading-tight" : ""}`}>
                {r.name}
              </span>
              <span className="flex shrink-0 items-baseline justify-between gap-3">
                <span
                  className="font-extrabold tracking-[-0.04em]"
                  style={{ fontSize: roomy ? Math.min(76, h * 0.36) : 27, lineHeight: 1.1 }}
                >
                  {formatPercent(r.n / total)}
                </span>
                <span className="text-[21px] font-medium">{formatCount(r.n)}개</span>
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}
