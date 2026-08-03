import { useSession } from "../store/session";

export function Header() {
  const screen = useSession((s) => s.screen);
  const goto = useSession((s) => s.goto);
  const report = useSession((s) => s.report);
  const rooms = useSession((s) => s.rooms);

  const tabs: Array<{ id: typeof screen; label: string; enabled: boolean }> = [
    { id: "upload", label: "대화 올리기", enabled: true },
    { id: "report", label: "리포트", enabled: report !== null },
    { id: "compare", label: "채팅방 비교", enabled: rooms.length >= 2 },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-paper/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[78rem] items-center gap-4 pl-5 sm:pl-8 pr-3 sm:pr-5 sm:h-16">
        <button
          type="button"
          onClick={() => goto("upload")}
          className="flex min-w-0 items-baseline gap-2 text-left"
        >
          <span className="display truncate text-lg leading-none sm:text-2xl">
            카카오톡 대화 분석기
          </span>
        </button>

        <nav className="ml-auto flex items-center gap-1 sm:gap-2">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              disabled={!tab.enabled}
              onClick={() => goto(tab.id)}
              className={[
                // `whitespace-nowrap` matters at 390 px: without it "대화 올리기"
                // and "채팅방 비교" each wrap to two lines and the bar grows.
                "relative whitespace-nowrap px-1.5 py-1.5 text-[14px] font-medium transition-colors sm:px-3 sm:text-[18px]",
                tab.enabled ? "text-ink-2 hover:text-ink" : "cursor-not-allowed text-ink-3/45",
                screen === tab.id ? "text-ink" : "",
              ].join(" ")}
            >
              {tab.label}
              {screen === tab.id && <span className="absolute inset-x-2 -bottom-px h-px bg-accent sm:inset-x-3" />}
            </button>
          ))}
        </nav>
      </div>
    </header>
  );
}
