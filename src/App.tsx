import { useEffect } from "react";
import { BusyOverlay } from "./components/BusyOverlay";
import { Notice } from "./components/Notice";
import { Compare } from "./screens/Compare";
import { Report } from "./screens/Report";
import { Speakers } from "./screens/Speakers";
import { Upload } from "./screens/Upload";
import { useSession } from "./store/session";

export function App() {
  const screen = useSession((s) => s.screen);
  const init = useSession((s) => s.init);
  const sync = useSession((s) => s.sync);

  useEffect(() => {
    void init();
  }, [init]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void sync();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [sync]);

  useEffect(() => {
    window.scrollTo(0, 0);
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- scroll to the top when the screen changes
  }, [screen]);

  return (
    <div className="flex min-h-dvh flex-col">
      <main className="flex-1">
        {screen === "upload" && <Upload />}
        {screen === "speakers" && <Speakers />}
        {screen === "report" && <Report />}
        {screen === "compare" && <Compare />}
      </main>
      <footer className="mx-auto w-full max-w-[80rem] px-4 py-8 text-sm text-ink-3 sm:px-8">© 2025-2026 이승준</footer>
      <Notice />
      <BusyOverlay />
    </div>
  );
}
