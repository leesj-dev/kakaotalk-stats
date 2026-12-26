import { useMemo, useState } from "react";
import { dayIndex } from "../analysis";
import { SpeakerToggleList } from "../components/SpeakerToggleList";
import { formatCount, formatSpan } from "../format";
import { useSession } from "../store/session";

/**
 * Between parsing and analysis: pick who counts.
 *
 * Group chats routinely contain a 뉴스봇 or a 공지 account whose thousands of
 * messages swamp every ranking. Deciding that automatically would be guessing —
 * a name is not proof — so the app suggests and the reader decides, once,
 * before any of the expensive work runs.
 */
export function Speakers() {
  const pending = useSession((s) => s.pending);
  const confirm = useSession((s) => s.confirmSpeakers);
  const cancel = useSession((s) => s.cancelPending);

  const [excluded, setExcluded] = useState<Set<number>>(() => new Set(pending?.excluded));
  // Only txt exports carry a room title. An English one names itself after the
  // date it was saved, so the reader supplies the heading here instead.
  const [name, setName] = useState(() => pending?.roomName ?? "");

  const kept = useMemo(() => pending?.speakers.filter((s) => !excluded.has(s.index)) ?? [], [pending, excluded]);
  const keptMessages = kept.reduce((sum, s) => sum + s.messages, 0);
  // Counted from the excluded speakers themselves, not as a remainder — the
  // remainder would silently fold in system lines nobody chose to exclude.
  const excludedMessages = (pending?.speakers ?? [])
    .filter((s) => excluded.has(s.index))
    .reduce((sum, s) => sum + s.messages, 0);

  if (pending === null) return null;

  const { update } = pending;
  const newcomers = update === null ? 0 : pending.speakers.filter((s) => s.index >= update.knownSpeakers).length;

  return (
    <div className="mx-auto max-w-[44rem] px-4 pb-24 pt-10 sm:px-8 sm:pt-14">
      <label className="block">
        <span className="text-sm font-semibold text-ink-3">대화방 이름</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="대화방 이름"
          className="mt-2 min-h-14 w-full rounded-2xl bg-paper-deep px-5 text-xl font-extrabold placeholder:font-normal placeholder:text-ink-3"
        />
      </label>
      <p className="mt-3 text-[0.9375rem] text-ink-3">
        {formatSpan(dayIndex(pending.firstTs), dayIndex(pending.lastTs))}, {pending.formatLabel}
      </p>
      {update !== null && (
        <p role="status" className="tnum mt-3 rounded-2xl bg-paper-deep px-5 py-4 text-[0.9375rem]">
          {update.replaced > 0 && (
            <span className="block">
              저장된 메시지 {formatCount(update.replaced)}개를 이 파일에서 다시 읽은 내용으로 바꿉니다.
            </span>
          )}
          {update.added === 0
            ? update.replaced === 0 && "새 메시지가 없습니다. 이미 저장된 대화와 같은 내용입니다."
            : `새 메시지 ${formatCount(update.added)}개를 추가합니다.${newcomers > 0 ? ` 새로운 이름이 ${newcomers}개 있습니다.` : ""}`}
          {update.overlap === 0 && (
            <span className="mt-1 block text-danger">
              저장된 대화와 겹치는 메시지가 없습니다. 같은 대화방의 파일인지 확인해 주세요.
            </span>
          )}
        </p>
      )}

      <h1 className="display mb-4 mt-11 text-2xl">분석할 사람</h1>
      <SpeakerToggleList speakers={pending.speakers} excluded={excluded} onChange={setExcluded} />

      <div className="sticky bottom-0 mt-8 flex flex-wrap items-center gap-2.5 bg-paper py-4">
        <button
          type="button"
          onClick={() =>
            void confirm(
              [...excluded].sort((a, b) => a - b),
              name,
            )
          }
          disabled={kept.length === 0}
          className="btn btn-now min-h-13 px-7 text-[1.0625rem]"
        >
          {kept.length}명 분석
        </button>
        <button type="button" onClick={cancel} className="btn min-h-13 px-6 text-[1.0625rem]">
          취소
        </button>
        <p className="tnum ml-auto text-sm text-ink-3">
          메시지 {formatCount(keptMessages)}개{excludedMessages > 0 && `, 제외 ${formatCount(excludedMessages)}개`}
        </p>
      </div>
    </div>
  );
}
