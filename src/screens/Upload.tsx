import { useRef, useState } from "react";
import { useSession } from "../store/session";
import { formatDay } from "../analysis";
import { dayIndex } from "../analysis/dates";

const ACCEPT = ".txt,.csv";

function isAllowed(file: File): boolean {
  return /\.(txt|csv)$/i.test(file.name);
}

/** An anonymised real export, bundled so the report can be seen without one. */
async function loadSample(addFiles: (files: File[]) => Promise<void>): Promise<void> {
  const response = await fetch(`${import.meta.env.BASE_URL}sample-chat.csv`);
  const blob = await response.blob();
  await addFiles([new File([blob], "샘플 대화방.csv", { type: "text/csv" })]);
}

export function Upload() {
  const addFiles = useSession((s) => s.addFiles);
  const rooms = useSession((s) => s.rooms);
  const openRoom = useSession((s) => s.openRoom);
  const removeRoom = useSession((s) => s.removeRoom);
  const removeEverything = useSession((s) => s.removeEverything);
  const busy = useSession((s) => s.busy);

  const [dragging, setDragging] = useState(false);
  const [rejected, setRejected] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const accept = (list: FileList | null) => {
    if (list === null) return;
    const files = [...list];
    const ok = files.filter(isAllowed);
    setRejected(ok.length === files.length ? null : "txt 또는 csv 파일만 읽을 수 있습니다.");
    if (ok.length > 0) void addFiles(ok);
  };

  return (
    <div className="mx-auto max-w-[78rem] px-5 pb-24 sm:px-8">
      {/* ---- hero ---- */}
      <section className="grid gap-10 border-b border-rule py-14 sm:py-20 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
        <div
          className="reveal"
          style={{ animationDelay: "40ms" }}
        >
          <h1 className="display mt-5 text-[clamp(2.6rem,9vw,5.4rem)]">
            우리의 대화,
            <br />한 눈에.
          </h1>
          <p className="mt-7 max-w-[38ch] text-xl leading-[1.5] text-ink-2 sm:text-[1rem]">
            카카오톡에서 내보내기한 대화 파일을 업로드하면 리듬·사람·말투·관계·답장 속도를 한 편의 리포트로 정리합니다. 파일은 이 브라우저 안에서만
            저장되고, 어디로도 전송되지 않습니다.
          </p>
        </div>

        {/* ---- dropzone ---- */}
        <div
          className="reveal"
          style={{ animationDelay: "140ms" }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            accept(e.dataTransfer.files);
          }}
        >
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy !== null}
            className={[
              "flex h-full min-h-[15rem] w-full flex-col items-center justify-center  rounded-sm border border-dashed px-6 py-12 text-center transition-colors",
              dragging ? "border-accent bg-accent-soft/45" : "border-rule-strong hover:border-ink hover:bg-paper-deep/60",
              busy !== null ? "cursor-wait opacity-60" : "",
            ].join(" ")}
          >
            <svg
              viewBox="0 0 40 40"
              className="size-9 text-ink-3"
              aria-hidden="true"
            >
              <path
                fill="none"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M20 27V9m0 0-6.5 6.5M20 9l6.5 6.5M7 24v5a2 2 0 0 0 2 2h22a2 2 0 0 0 2-2v-5"
              />
            </svg>
            <span className="text-lg font-semibold mt-2">대화 파일을 끌어다 놓거나 눌러서 고르세요</span>
            <span className="max-w-[30ch] text-md leading-relaxed text-ink-3">나눠서 내보낸 파일은 한꺼번에 선택하세요</span>
          </button>

          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            multiple
            className="sr-only"
            onChange={(e) => {
              accept(e.target.files);
              e.target.value = "";
            }}
          />
          {rejected !== null && <p className="mt-3 text-[0.78rem] text-accent">{rejected}</p>}

          <p className="mt-4 text-center text-md text-ink-3">
            파일이 없다면{" "}
            <button
              type="button"
              onClick={() => void loadSample(addFiles)}
              disabled={busy !== null}
              className="text-ink underline decoration-rule-strong underline-offset-4 hover:text-accent disabled:opacity-50"
            >
              샘플 대화로 둘러보기
            </button>
          </p>
        </div>
      </section>

      {/* ---- saved rooms ---- */}
      {rooms.length > 0 && (
        <section className="py-12 sm:py-16">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="display mt-3 text-[1.7rem] sm:text-[2rem]">저장된 리포트</h2>
            <button
              type="button"
              onClick={() => {
                if (confirm("저장된 대화를 전부 지웁니다. 되돌릴 수 없습니다.")) {
                  void removeEverything();
                }
              }}
              className="text-md text-ink-3 underline decoration-rule-strong underline-offset-4 hover:text-accent"
            >
              전부 지우기
            </button>
          </div>

          <ul className="mt-7 grid gap-px overflow-hidden rounded-sm bg-rule sm:grid-cols-2 lg:grid-cols-3">
            {rooms.map((room) => (
              <li
                key={room.roomId}
                className="bg-paper"
              >
                <div className="group flex h-full flex-col gap-4 p-5 transition-colors hover:bg-paper-deep/70">
                  <button
                    type="button"
                    onClick={() => void openRoom(room.roomId)}
                    className="flex-1 text-left"
                  >
                    <p className="truncate text-xl font-bold">{room.roomName}</p>
                    <p className="mt-2 text-md text-ink-3">
                      {room.speakers.length}명 · <span className="tnum">{room.messages.toLocaleString("ko-KR")}</span>건
                    </p>
                    <p className="mt-1 text-md text-ink-3">
                      {formatDay(dayIndex(room.firstTs))} ~ {formatDay(dayIndex(room.lastTs))}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => void removeRoom(room.roomId)}
                    className="self-start text-md text-ink-3 opacity-0 transition-opacity hover:text-accent focus-visible:opacity-100 group-hover:opacity-100"
                  >
                    지우기
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
