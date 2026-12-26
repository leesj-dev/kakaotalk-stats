/**
 * Turn export bytes into text.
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
