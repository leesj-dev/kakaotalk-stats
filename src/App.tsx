import { useEffect } from "react";
import { Header } from "./components/Header";
import { Upload } from "./screens/Upload";
import { Speakers } from "./screens/Speakers";
import { Report } from "./screens/Report";
import { Compare } from "./screens/Compare";
import { BusyOverlay } from "./components/BusyOverlay";
import { Notice } from "./components/Notice";
import { useSession } from "./store/session";

export default function App() {
  const screen = useSession((s) => s.screen);
  const init = useSession((s) => s.init);

  useEffect(() => {
    void init();
  }, [init]);

  return (
    <div className="grain min-h-dvh">
      <Header />
      <main>
        {screen === "upload" && <Upload />}
        {screen === "speakers" && <Speakers />}
        {screen === "report" && <Report />}
        {screen === "compare" && <Compare />}
      </main>
      <Footer />
      <Notice />
      <BusyOverlay />
    </div>
  );
}

function Footer() {
  return (
    <footer className="border-t border-rule">
      <div className="mx-auto flex max-w-[78rem] flex-wrap items-center justify-between gap-3 px-5 py-8 text-sm text-ink-3 sm:px-8">
        <p>© 2026 이승준. All rights reserved.</p>
        <p>파일은 브라우저 내부에만 저장되며 외부로 나가지 않습니다.</p>
      </div>
    </footer>
  );
}
