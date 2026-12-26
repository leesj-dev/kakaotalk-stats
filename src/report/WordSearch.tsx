import { useEffect, useState } from "react";
import type { Periods, Report, WordUse } from "../analysis";
import * as worker from "../worker/client";
import { WordCard } from "./WordCard";

/** Look any word up: who said it first, who says it most, and when. */
export function WordSearch({
  report,
  query,
  onQuery: setQuery,
}: {
  report: Report;
  query: string;
  onQuery: (query: string) => void;
}) {
  const [draft, setDraft] = useState(query);
  const [found, setFound] = useState<{ use: WordUse; periods: Periods | null } | null>(null);
  const [failed, setFailed] = useState(false);

  // oxlint-disable-next-line react/set-state-in-effect -- the input follows a query chosen elsewhere
  useEffect(() => setDraft(query), [query]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- drop the old result before asking again
    setFound(null);
    setFailed(false);
    if (query === "") return;
    let stale = false;
    worker
      .lookup(report.roomId, report.excluded, report.range, query)
      .then((result) => {
        if (!stale) setFound(result);
      })
      .catch(() => {
        if (!stale) setFailed(true);
      });
    return () => {
      stale = true;
    };
  }, [query, report.roomId, report.excluded, report.range]);

  return (
    <section>
      <form
        role="search"
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(draft.trim());
        }}
      >
        <input
          type="search"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (e.target.value === "") setQuery("");
          }}
          placeholder="단어 찾기"
          aria-label="단어 찾기"
          className="min-h-12 w-full min-w-0 max-w-md rounded-2xl bg-paper-deep px-4 placeholder:text-ink-3"
        />
        <button type="submit" disabled={draft.trim() === ""} className="btn min-h-12 rounded-2xl px-5">
          찾기
        </button>
      </form>
      <div aria-live="polite">
        {failed && <p className="mt-5 text-ink-2">저장된 대화를 불러오지 못했습니다.</p>}
        {query !== "" && found === null && !failed && <p className="mt-5 text-ink-3">찾는 중</p>}
        {found !== null && found.use.total === 0 && <p className="mt-5 text-ink-2">‘{query}’ 사용 기록이 없습니다.</p>}
        {found !== null && found.use.total > 0 && (
          <div className="mt-8">
            <WordCard report={report} use={found.use} periods={found.periods} />
          </div>
        )}
      </div>
    </section>
  );
}
