import { useRef, useState } from "react";
import { dayIndex } from "../analysis";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Hint } from "../components/Hint";
import { Segmented } from "../components/Segmented";
import { formatCount, formatSpan } from "../format";
import { useSession } from "../store/session";

const ACCEPT = ".txt,.csv,.zip";

const GUIDES = [
  {
    device: "아이폰",
    steps: [
      "채팅방 오른쪽 위 메뉴를 누릅니다.",
      "설정에서 대화 내용 내보내기를 누릅니다.",
      "파일 앱에 저장한 뒤 여기에 올립니다.",
    ],
  },
  {
    device: "안드로이드",
    steps: [
      "채팅방 오른쪽 위 메뉴를 누릅니다.",
      "설정에서 대화 내용 내보내기를 누릅니다.",
      "텍스트로 저장한 뒤 여기에 올립니다.",
    ],
  },
  {
    device: "Windows",
    steps: [
      "채팅방 오른쪽 위 메뉴를 누릅니다.",
      "대화 내용에서 대화 내보내기를 누릅니다.",
      "저장한 txt 파일을 여기에 올립니다.",
    ],
  },
  {
    device: "macOS",
    steps: [
      "채팅방 오른쪽 위 메뉴를 누릅니다.",
      "채팅방 설정에서 대화 내용 저장을 누릅니다.",
      "저장한 csv 파일을 여기에 올립니다.",
    ],
  },
];

/** An anonymised real export, bundled so the report can be seen without one. */
async function loadSample(addFiles: (files: File[]) => Promise<void>): Promise<void> {
  const response = await fetch(`${import.meta.env.BASE_URL}sample-chat.csv`);
  const blob = await response.blob();
  await addFiles([new File([blob], "샘플 대화방.csv", { type: "text/csv" })]);
}

/** The likeliest place this reader's export is coming from. */
function likelyDevice(): number {
  if (/iPhone|iPad/.test(navigator.userAgent)) return 0;
  if (/Android/.test(navigator.userAgent)) return 1;
  return /Macintosh/.test(navigator.userAgent) ? 3 : 2;
}

export function Upload() {
  const addFiles = useSession((s) => s.addFiles);
  const rooms = useSession((s) => s.rooms);
  const openRoom = useSession((s) => s.openRoom);
  const removeRoom = useSession((s) => s.removeRoom);
  const removeEverything = useSession((s) => s.removeEverything);
  const goto = useSession((s) => s.goto);
  const busy = useSession((s) => s.busy);

  const [device, setDevice] = useState(likelyDevice);
  const [dragging, setDragging] = useState(false);
  const [rejected, setRejected] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  /** The saved room the next chosen files are added to. */
  const intoRef = useRef<string | undefined>(undefined);

  const choose = (into?: string) => {
    intoRef.current = into;
    inputRef.current?.click();
  };

  const accept = (list: FileList | null, into?: string) => {
    if (list === null) return;
    const files = [...list];
    const ok = files.filter((f) => /\.(txt|csv|zip)$/i.test(f.name));
    setRejected(ok.length < files.length);
    if (ok.length > 0) void addFiles(ok, into);
  };

  return (
    <div className="mx-auto max-w-[80rem] space-y-13 px-4 pb-16 pt-10 sm:space-y-16 sm:px-8 sm:pt-14">
      <section className="flex flex-wrap items-end justify-between gap-x-16 gap-y-9">
        <div>
          <img src="/favicon.svg" alt="" className="mb-5 size-14 sm:mb-6 sm:size-16" />
          <h1 className="display text-[clamp(2rem,6vw,3.5rem)]">톡결산</h1>
          <p className="mt-4 text-[1.0625rem] text-ink-2">
            카카오톡 대화 파일로 유행어, 시간대, 답장 속도, 관계를 분석합니다.
          </p>
        </div>
        <div
          aria-hidden="true"
          className="flex w-full max-w-lg flex-col gap-3 text-[1.0625rem] sm:text-[1.1875rem] lg:w-[32rem]"
        >
          <p className="bubble self-start bg-paper-deep px-5 py-3">
            오늘 휴강이래 <strong className="font-extrabold">야르</strong>
          </p>
          <p className="bubble self-start bg-paper-deep px-5 py-3">
            치킨도 도착 <strong className="font-extrabold">야르</strong>
          </p>
          <p className="bubble-now self-end bg-now px-5 py-3 text-now-ink">
            내일도 쉰다 <strong className="font-extrabold">야르</strong>
          </p>
        </div>
      </section>

      <section
        aria-label="대화 파일 올리기"
        className={[
          "flex flex-wrap items-center justify-between gap-x-10 gap-y-6 rounded-[1.75rem] bg-paper-deep p-6 outline-2 -outline-offset-2 transition-colors sm:p-9",
          dragging ? "outline-ink" : "outline-transparent",
        ].join(" ")}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          accept(e.dataTransfer.files);
        }}
      >
        <div>
          <h2 className="display text-2xl">대화 파일 올리기</h2>
          <p className="mt-2 text-ink-3">
            txt, csv, zip 지원. 나눠서 내보낸 파일은 함께 선택하세요. 파일은 이 브라우저 밖으로 나가지 않습니다.
          </p>
          {rejected && (
            <p role="alert" className="mt-2 text-danger">
              txt, csv, zip 파일만 올릴 수 있습니다.
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => choose()}
            disabled={busy !== null}
            className="btn btn-now min-h-13 px-7 text-[1.0625rem]"
          >
            파일 선택
          </button>
          <button
            type="button"
            onClick={() => void loadSample(addFiles)}
            disabled={busy !== null}
            className="btn min-h-13 rounded-2xl bg-raised px-6 text-[1.0625rem]"
          >
            예시 보기
          </button>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          multiple
          tabIndex={-1}
          aria-hidden="true"
          className="hidden"
          onChange={(e) => {
            accept(e.target.files, intoRef.current);
            e.target.value = "";
          }}
        />
      </section>

      <div className="grid gap-x-16 gap-y-12 lg:grid-cols-2 [&>*]:min-w-0">
        <section>
          <h2 className="display text-2xl">대화 내보내는 방법</h2>
          <div className="mt-5 max-w-[20.5rem]">
            <Segmented label="기기" options={GUIDES.map((g) => g.device)} active={device} onChange={setDevice} />
          </div>
          <ol className="mt-5 list-decimal space-y-3 pl-6 text-[1.0625rem] marker:text-ink-3">
            {GUIDES[device].steps.map((step) => (
              <li key={step} className="pl-1">
                {step}
              </li>
            ))}
          </ol>
        </section>

        {rooms.length > 0 && (
          <section>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="display text-2xl">저장된 대화방</h2>
              {rooms.length >= 2 && (
                <button type="button" onClick={() => goto("compare")} className="btn">
                  대화방 비교
                </button>
              )}
            </div>
            <ul className="mt-5 space-y-2.5">
              {rooms.map((room) => (
                <li
                  key={room.roomId}
                  className="rounded-[1.25rem] bg-paper-deep transition-colors hover:bg-paper-inset"
                >
                  <div className="flex items-center pr-2">
                    <button
                      type="button"
                      onClick={() => void openRoom(room.roomId)}
                      className="flex min-w-0 flex-1 items-center justify-between gap-4 rounded-[1.25rem] py-4 pl-5 pr-2 text-left"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[1.0625rem] font-semibold">{room.roomName}</span>
                        <span className="mt-0.5 block text-sm text-ink-3">
                          {room.speakers.length}명, {formatSpan(dayIndex(room.firstTs), dayIndex(room.lastTs))}
                          {room.unsaved && ", 저장되지 않음"}
                        </span>
                      </span>
                      <span className="tnum shrink-0 text-[0.9375rem] text-ink-2">{formatCount(room.messages)}개</span>
                    </button>
                    <Hint text="새 파일 추가">
                      <button
                        type="button"
                        aria-label={`${room.roomName}에 새 파일 추가`}
                        disabled={busy !== null}
                        onClick={() => choose(room.roomId)}
                        className="grid size-11 shrink-0 place-items-center rounded-xl text-ink-3 hover:text-ink"
                      >
                        <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
                          <path
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            d="M10 4v12M4 10h12"
                          />
                        </svg>
                      </button>
                    </Hint>
                    <ConfirmDialog
                      title={`‘${room.roomName}’ 대화를 삭제할까요?`}
                      description="이 브라우저에 저장된 대화를 삭제합니다."
                      confirmLabel="삭제"
                      onConfirm={() => void removeRoom(room.roomId)}
                      aria-label={`${room.roomName} 삭제`}
                      className="grid size-11 shrink-0 place-items-center rounded-xl text-ink-3 hover:text-danger"
                    >
                      <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
                        <path
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M3.5 5.5h13M8 5.5V3.8c0-.4.3-.8.8-.8h2.4c.5 0 .8.4.8.8v1.7M5.2 5.5l.7 10c0 .8.7 1.5 1.5 1.5h5.2c.8 0 1.5-.7 1.5-1.5l.7-10"
                        />
                      </svg>
                    </ConfirmDialog>
                  </div>
                  {room.outdated && (
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 pb-4 text-sm text-ink-2">
                      <p>대화를 읽는 방식이 바뀌었습니다. 파일을 다시 올리면 반영됩니다.</p>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => choose(room.roomId)}
                        className="btn bg-raised"
                      >
                        파일 다시 올리기
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <ConfirmDialog
              title="저장된 대화를 모두 삭제할까요?"
              description="되돌릴 수 없습니다."
              confirmLabel="모두 삭제"
              onConfirm={() => void removeEverything()}
              className="mt-3 min-h-11 text-sm text-ink-3 hover:text-danger"
            >
              모두 삭제
            </ConfirmDialog>
          </section>
        )}
      </div>
    </div>
  );
}
