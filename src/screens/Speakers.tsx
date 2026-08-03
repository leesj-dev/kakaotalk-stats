import { useMemo, useState } from "react";
import { formatDay } from "../analysis";
import { dayIndex } from "../analysis/dates";
import { useSession } from "../store/session";
import { SpeakerToggleList } from "../components/SpeakerToggleList";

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

  const [excluded, setExcluded] = useState<Set<number>>(
    () => new Set(pending?.speakers.filter((s) => s.looksLikeBot).map((s) => s.index) ?? []),
  );
  // Only txt exports carry a room title. An English one names itself after the
  // date it was saved, so the reader supplies the heading here instead.
  const [name, setName] = useState(() => pending?.roomName ?? "");

  const kept = useMemo(
    () => pending?.speakers.filter((s) => !excluded.has(s.index)) ?? [],
    [pending, excluded],
  );
  const keptMessages = kept.reduce((sum, s) => sum + s.messages, 0);
  // Counted from the excluded speakers themselves, not as a remainder — the
  // remainder would silently fold in system lines nobody chose to exclude.
  const excludedMessages = (pending?.speakers ?? [])
    .filter((s) => excluded.has(s.index))
    .reduce((sum, s) => sum + s.messages, 0);

  if (pending === null) return null;

  const suggested = pending.speakers.filter((s) => s.looksLikeBot);

  return (
    <div className="mx-auto max-w-[52rem] px-5 pb-24 sm:px-8">
      <header className="py-12 sm:py-16">
        <p className="kicker">
          {pending.formatLabel} 내보내기 · {pending.totalMessages.toLocaleString("ko-KR")}건
        </p>
        <label className="mt-5 block">
          <span className="sr-only">채팅방 이름</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="채팅방 이름"
            aria-label="채팅방 이름"
            className="display w-full border-b border-transparent bg-transparent pb-1 text-[clamp(2rem,6vw,3.4rem)] text-ink outline-none transition-colors placeholder:text-rule-strong hover:border-rule focus:border-ink"
          />
        </label>
        <p className="mt-4 text-[0.85rem] text-ink-3">
          {formatDay(dayIndex(pending.firstTs))} – {formatDay(dayIndex(pending.lastTs))}
        </p>
        <p className="mt-6 max-w-[46ch] text-[0.92rem] leading-[1.85] text-ink-2">
          분석에 넣을 사람을 골라주세요. 봇이나 공지 계정을 빼면 단어·답장·관계 통계가 훨씬
          정확해집니다.
        </p>
        {suggested.length > 0 && (
          <p className="mt-3 max-w-[46ch] text-[0.8rem] leading-relaxed text-accent">
            이름만 보고 {suggested.map((s) => `‘${s.name}’`).join(", ")}
            을(를) 봇으로 짐작해 미리 빼 뒀습니다. 사람이라면 다시 켜주세요.
          </p>
        )}
      </header>

      <SpeakerToggleList
        speakers={pending.speakers}
        excluded={excluded}
        onChange={setExcluded}
      />

      <div className="sticky bottom-0 mt-10 flex flex-wrap items-center gap-4 border-t border-rule bg-paper/90 py-5 backdrop-blur-md">
        <button
          type="button"
          onClick={() => void confirm([...excluded].sort((a, b) => a - b), name)}
          disabled={kept.length === 0}
          className="rounded-sm border border-ink bg-ink px-5 py-2.5 text-[0.85rem] font-medium text-paper transition-opacity hover:opacity-85 disabled:opacity-40"
        >
          {kept.length}명으로 분석하기
        </button>
        <button
          type="button"
          onClick={cancel}
          className="text-[0.8rem] text-ink-3 underline decoration-rule-strong underline-offset-4 hover:text-ink"
        >
          취소
        </button>
        <p className="ml-auto text-[0.78rem] tabular-nums text-ink-3">
          {keptMessages.toLocaleString("ko-KR")}건 분석
          {excludedMessages > 0 && ` · ${excludedMessages.toLocaleString("ko-KR")}건 제외`}
        </p>
      </div>
    </div>
  );
}
