import { useSession } from "../store/session";

export function Brand() {
  const goto = useSession((s) => s.goto);
  return (
    <button
      type="button"
      onClick={() => goto("upload")}
      className="flex items-center gap-2 whitespace-nowrap self-start text-left text-[1.125rem] font-extrabold leading-snug"
    >
      <img src="/favicon.svg" alt="" className="size-6 shrink-0" />
      톡결산
    </button>
  );
}
