import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { isZip, unzipTexts } from "../src/parser";

/** A minimal archive writer; `streamed` leaves the local sizes blank, as phones do. */
function zip(entries: Array<{ name: string; body: string; store?: boolean; locked?: boolean }>): ArrayBuffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name);
    const data = e.store ? Buffer.from(e.body) : deflateRawSync(Buffer.from(e.body));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(name.length, 26);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(e.locked ? 1 : 0, 8);
    dir.writeUInt16LE(e.store ? 0 : 8, 10);
    dir.writeUInt32LE(data.length, 20);
    dir.writeUInt16LE(name.length, 28);
    dir.writeUInt32LE(offset, 42);
    locals.push(local, name, data);
    central.push(dir, name);
    offset += 30 + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(offset, 16);
  const all = Buffer.concat([...locals, ...central, end]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}

const text = (b: ArrayBuffer) => new TextDecoder().decode(b);

describe("zip", () => {
  it("returns only the conversations, deflated or stored", async () => {
    const archive = zip([
      { name: "chat/KakaoTalkChats.txt", body: "안녕하세요 ".repeat(200) },
      { name: "chat/photo.jpg", body: "x" },
      { name: "방.csv", body: "Date,User,Message", store: true },
    ]);
    expect(isZip(archive)).toBe(true);
    const files = await unzipTexts(archive);
    expect(files.map((f) => f.name)).toEqual(["KakaoTalkChats.txt", "방.csv"]);
    expect(text(files[0].buffer)).toBe("안녕하세요 ".repeat(200));
    expect(text(files[1].buffer)).toBe("Date,User,Message");
  });

  it("refuses a locked or truncated archive instead of returning rubbish", async () => {
    const locked = zip([{ name: "a.txt", body: "a", locked: true }]);
    await expect(unzipTexts(locked)).rejects.toThrow("암호");
    await expect(unzipTexts(locked.slice(0, 40))).rejects.toThrow("손상");
  });

  it("stops inflating past the limit", async () => {
    const archive = zip([{ name: "a.txt", body: "0".repeat(5_000_000) }]);
    expect(archive.byteLength).toBeLessThan(20_000);
    await expect(unzipTexts(archive, 1_000_000)).rejects.toThrow("너무 커서");
    // The limit is for the whole archive.
    const two = zip([
      { name: "a.txt", body: "0".repeat(700_000) },
      { name: "b.txt", body: "0".repeat(700_000), store: true },
    ]);
    await expect(unzipTexts(two, 1_000_000)).rejects.toThrow("너무 커서");
    expect(await unzipTexts(two)).toHaveLength(2);
  });

  it("says a cut-off or garbled archive is damaged", async () => {
    const whole = zip([{ name: "a.txt", body: "안녕하세요 ".repeat(200) }]);
    const change = (edit: (view: DataView, central: number) => void) => {
      const copy = whole.slice(0);
      const view = new DataView(copy);
      edit(view, view.getUint32(copy.byteLength - 6, true));
      return copy;
    };
    const bad = [
      change((view, at) => view.setUint32(at + 42, 0x7fffffff, true)), // local header outside the file
      change((view, at) => view.setUint32(at + 20, 0x7fffffff, true)), // data outside the file
      change((view) => view.setUint32(40, 0xffffffff, true)), // not deflate data
    ];
    for (const archive of bad) await expect(unzipTexts(archive)).rejects.toThrow("손상");
  });
});
