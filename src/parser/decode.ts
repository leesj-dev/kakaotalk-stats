/**
 * Turn export bytes into text.
 *
 * v1 read the file as a base64 data URL, `atob`'d it, then `.split("")` into an
 * array of one-character strings — hundreds of megabytes of garbage for a 19 MB
 * file, all on the main thread. Reading the ArrayBuffer directly skips all of it.
 *
 * Modern exports are UTF-8. Older Windows ones are CP949, which is why the
 * strict decode gets a second attempt rather than producing 뷁-soup.
 */
export function decodeBuffer(buffer: ArrayBuffer): { text: string; encoding: string } {
  const bytes = new Uint8Array(buffer);
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes), encoding: "utf-8" };
  } catch {
    // Not valid UTF-8.
  }
  try {
    return { text: new TextDecoder("euc-kr").decode(bytes), encoding: "euc-kr" };
  } catch {
    // The runtime does not ship the legacy decoder (Node without full ICU).
  }
  return { text: new TextDecoder("utf-8").decode(bytes), encoding: "utf-8 (lossy)" };
}
