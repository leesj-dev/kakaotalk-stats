import { useCallback, useRef, useState, type ComponentType } from "react";
import { dayIndex, type Report } from "../analysis";
import { formatSpan } from "../format";
import { BuzzFace } from "./cards/BuzzFace";
import { Card } from "./cards/Card";
import { ChemistryFace } from "./cards/ChemistryFace";
import { ClockFace } from "./cards/ClockFace";
import { CoverFace } from "./cards/CoverFace";
import { LaughterFace } from "./cards/LaughterFace";
import type { FaceProps, Tone } from "./cards/layout";
import { PersonalFace } from "./cards/PersonalFace";
import { RecordsFace } from "./cards/RecordsFace";
import { ShareFace } from "./cards/ShareFace";
import { SummaryFace } from "./cards/SummaryFace";
import { TitlesFace } from "./cards/TitlesFace";
import { WordsFace } from "./cards/WordsFace";
import { Empty } from "./Section";
import { useSpeakers } from "./useSpeakers";

interface Entry {
  name: string;
  tone: Tone;
  face: ComponentType<FaceProps>;
  /** Left out when the room has nothing to put on it. */
  has?: (report: Report) => boolean;
}

const ENTRIES: Entry[] = [
  { name: "표지", tone: "now", face: CoverFace },
  { name: "메시지", tone: "paper", face: ShareFace, has: (r) => r.overview.speakers >= 2 },
  { name: "시간", tone: "ink", face: ClockFace },
  { name: "기록", tone: "paper", face: RecordsFace },
  {
    name: "유행어",
    tone: "now",
    face: BuzzFace,
    has: (r) => r.buzz !== null && r.buzz.periods !== null && r.buzz.current.length + r.buzz.past.length >= 2,
  },
  { name: "단어", tone: "paper", face: WordsFace, has: (r) => (r.words?.top.length ?? 0) >= 5 },
  { name: "웃음", tone: "ink", face: LaughterFace, has: (r) => r.words?.laughter.some((l) => l.letters > 0) ?? false },
  { name: "케미", tone: "paper", face: ChemistryFace, has: (r) => r.network.total >= 20 },
  { name: "칭호", tone: "ink", face: TitlesFace, has: (r) => r.titles.length >= 3 },
  { name: "한 장 요약", tone: "now", face: SummaryFace },
];

/** The period's story as pictures sized for a phone, and one card per person. */
export function Cards({ report }: { report: Report }) {
  const speakers = useSpeakers(report, 6);
  const everyone = useSpeakers(report, 30);
  const [saving, setSaving] = useState(false);
  const savers = useRef(new Map<string, () => Promise<void>>());
  const register = useCallback((name: string, save: (() => Promise<void>) | null) => {
    if (save === null) savers.current.delete(name);
    else savers.current.set(name, save);
  }, []);

  if (report.overview.messages === 0) return <Empty>메시지가 없습니다.</Empty>;

  const room = report.roomName;
  const when = formatSpan(dayIndex(report.overview.firstTs), dayIndex(report.overview.lastTs));

  const saveAll = async () => {
    setSaving(true);
    for (const { name } of ENTRIES) await savers.current.get(name)?.();
    setSaving(false);
  };

  const grid = "grid grid-cols-[repeat(auto-fill,minmax(min(17rem,100%),1fr))] gap-x-6 gap-y-10";
  return (
    <div>
      <div className="mb-7 flex justify-end">
        <button type="button" onClick={() => void saveAll()} disabled={saving} className="btn btn-now">
          {saving ? "저장하는 중" : "대화방 카드 모두 저장"}
        </button>
      </div>

      <ul className={grid}>
        {ENTRIES.filter((e) => e.has?.(report) ?? true).map(({ name, tone, face: FaceOf }) => (
          <Card key={name} name={name} file={`${room} ${name}`} tone={tone} foot={[room, "톡결산"]} register={register}>
            <FaceOf report={report} speakers={speakers} room={room} when={when} tone={tone} />
          </Card>
        ))}
      </ul>

      <h2 className="display mb-6 mt-16 text-[1.375rem]">개인 카드</h2>
      <ul className={grid}>
        {everyone.map((s) => (
          <Card key={s.index} name={s.name} file={`${room} ${s.name}`} tone="paper" foot={[room, when]}>
            <PersonalFace report={report} speaker={s} />
          </Card>
        ))}
      </ul>
    </div>
  );
}
