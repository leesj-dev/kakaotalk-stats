import { decodeBuffer } from "./decode";

export interface ZipEntry {
  name: string;
  buffer: ArrayBuffer;
}

const END = 0x06054b50;
const CENTRAL = 0x02014b50;

export function isZip(buffer: ArrayBuffer): boolean {
  return buffer.byteLength > 22 && new DataView(buffer).getUint32(0, true) === 0x04034b50;
}

const LOCAL = 0x04034b50;

/** Some ten times the longest chats; a small zip can claim to hold far more. */
const MAX_TEXT_BYTES = 200 * 1024 * 1024;

const damaged = () => new Error("zip 파일이 손상되어 열 수 없습니다.");
const tooLarge = () => new Error("zip 안의 대화 파일이 너무 커서 열 수 없습니다. 압축을 풀어 파일을 따로 올려 주세요.");

/** Stops as soon as there is more than `limit`, whatever the zip said the size was. */
async function inflate(bytes: Uint8Array, limit: number): Promise<ArrayBuffer> {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read().catch(() => {
      throw damaged();
    });
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      void reader.cancel().catch(() => undefined);
      throw tooLarge();
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out.buffer;
}

/**
 * The txt and csv files inside a zip.
 *
 * A phone export with media arrives as one archive, so only the entries that
 * can be a conversation are inflated and the photos are never touched. Sizes
 * come from the central directory because streaming writers leave them blank in
 * the local headers.
 */
export async function unzipTexts(buffer: ArrayBuffer, limit = MAX_TEXT_BYTES): Promise<ZipEntry[]> {
  const view = new DataView(buffer);
  let end = buffer.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== END) end--;
  if (end < 0) throw damaged();

  const out: ZipEntry[] = [];
  let room = limit;
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    if (at + 46 > buffer.byteLength || view.getUint32(at, true) !== CENTRAL) {
      throw damaged();
    }
    const encrypted = (view.getUint16(at + 8, true) & 1) === 1;
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = decodeBuffer(buffer.slice(at + 46, at + 46 + nameLength)).text;
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);

    if (!/\.(txt|csv)$/i.test(name) || name.startsWith("__MACOSX/")) continue;
    if (encrypted) throw new Error("암호가 걸린 zip 파일은 열 수 없습니다.");
    if (local + 30 > buffer.byteLength || view.getUint32(local, true) !== LOCAL) throw damaged();
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    if (start + size > buffer.byteLength) throw damaged();
    if (method !== 0 && method !== 8) throw new Error("지원하지 않는 zip 압축 방식입니다.");
    if (method === 0 && size > room) throw tooLarge();
    const content = method === 0 ? buffer.slice(start, start + size) : await inflate(new Uint8Array(buffer, start, size), room);
    room -= content.byteLength;
    out.push({ name: name.split("/").pop()!, buffer: content });
  }
  return out;
}
