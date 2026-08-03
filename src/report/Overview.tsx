import type { Report } from "../analysis";
import { formatDay } from "../analysis";
import { DataRow, DataTable, Figure } from "../charts/Figure";
import { RankedBars } from "../charts/RankedBars";
import { Section } from "./Section";
import { StatTile, TileRow } from "./StatTile";
import { count, legendOf, pct, useSpeakers } from "./useSpeakers";

export function Overview({ report }: { report: Report }) {
  const speakers = useSpeakers(report);
  const { overview, media, time } = report;

  const shareData = speakers.map((s) => ({
    key: String(s.index),
    label: s.name,
    value: report.traits[s.index].messages,
    color: s.color,
    sub: pct(report.traits[s.index].share, 1),
  }));

  const mediaRows = [
    { label: "사진", value: media.total.photo },
    { label: "동영상", value: media.total.video },
    { label: "이모티콘", value: media.total.emoticon },
    { label: "링크", value: media.total.link },
    { label: "파일", value: media.total.file },
    { label: "음성", value: media.total.voice },
    { label: "삭제된 메시지", value: media.total.deleted },
  ].filter((row) => row.value > 0);

  // Only mention what actually happened — "시스템 알림 0건 제외" is noise, and a
  // narrowed date range often contains none.
  const systemNote =
    media.system === 0 ? "" : `시스템 알림 ${count(media.system)}건은 발화에서 제외했습니다.`;
  const excludedNote =
    report.excluded.length === 0
      ? ""
      : `${systemNote === "" ? "" : " "}${report.excluded.map((i) => report.speakers[i]).join(", ")}은(는) 분석에서 뺐습니다.`;

  return (
    <Section
      id="overview"
      numeral="00"
      title="한눈에"
      lede={`${systemNote}${excludedNote}` || undefined}
    >
      <TileRow>
        <StatTile
          label="대화한 사람"
          value={count(overview.speakers)}
          unit="명"
          size="lg"
        />
        <StatTile
          label="대화 개수"
          value={count(overview.messages)}
          unit="건"
          size="lg"
        />
        <StatTile
          label="글자 수"
          value={count(overview.characters)}
          unit="자"
          size="lg"
        />
        <StatTile
          label="함께한 기간"
          value={count(overview.spanDays)}
          unit="일"
          size="lg"
        />
        <StatTile
          label="대화한 날"
          value={count(overview.activeDays)}
          unit="일"
          size="lg"
          note={`전체의 ${pct(overview.spanDays === 0 ? 0 : overview.activeDays / overview.spanDays)}`}
        />
        <StatTile
          label="하루 평균"
          value={count(Math.round(overview.perActiveDay))}
          unit="건"
          size="lg"
        />
      </TileRow>

      <Figure
        title="발화 점유율"
        legend={legendOf(speakers)}
        views={[
          {
            id: "chart",
            label: "그래프",
            render: () => (
              <RankedBars
                data={shareData}
                format={(v) => `${count(v)}건`}
              />
            ),
          },
          {
            id: "table",
            label: "표",
            render: () => (
              <DataTable head={["이름", "메시지", "비율", "평균 길이"]}>
                {speakers.map((s) => (
                  <DataRow
                    key={s.index}
                    cells={[
                      s.name,
                      count(report.traits[s.index].messages),
                      pct(report.traits[s.index].share, 1),
                      `${report.traits[s.index].meanLength.toFixed(1)}자`,
                    ]}
                  />
                ))}
              </DataTable>
            ),
          },
        ]}
      />

      <div className="grid gap-12 lg:grid-cols-[1.4fr_1fr] lg:gap-14">
        <Figure title="기억할 만한 날">
          <dl className="space-y-0">
            <Record
              term="가장 많이 말한 날"
              value={time.peakDay === null ? "—" : `${formatDay(time.peakDay.day)} · ${count(time.peakDay.count)}건`}
            />
            <Record
              term="가장 오래 이어진 연속 대화"
              value={
                time.longestStreak === null
                  ? "—"
                  : `${time.longestStreak.days}일 · ${formatDay(time.longestStreak.from)} – ${formatDay(time.longestStreak.to)}`
              }
            />
            <Record
              term="가장 길었던 침묵"
              value={
                time.longestSilence === null
                  ? "—"
                  : `${time.longestSilence.days}일 · ${formatDay(time.longestSilence.from)} – ${formatDay(time.longestSilence.to)}`
              }
            />
            <Record
              term="대화 한 묶음의 길이"
              value={`평균 ${overview.meanSessionLength.toFixed(0)}건 · ${Math.round(overview.meanSessionDurationMs / 60000)}분`}
            />
          </dl>
        </Figure>

        {mediaRows.length > 0 && (
          <Figure title="주고받은 것들">
            <RankedBars
              data={mediaRows.map((row) => ({
                key: row.label,
                label: row.label,
                value: row.value,
              }))}
              format={(v) => `${count(v)}건`}
              labelWidth="minmax(4rem, 6rem)"
            />
          </Figure>
        )}
      </div>
    </Section>
  );
}

function Record({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-rule py-3 last:border-0">
      <dt className="text-[0.82rem] text-ink-2">{term}</dt>
      <dd className="text-[0.92rem] font-semibold">{value}</dd>
    </div>
  );
}
