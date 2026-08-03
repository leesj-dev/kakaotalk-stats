import { classify } from "./classify";
import { NO_SPEAKER, type Corpus, type ParseResult, type SourceFormat } from "./types";

export interface BuildOptions {
  roomId: string;
  roomName: string;
}

/**
 * Fold one or more parsed files (a chat exported in parts is normal) into a
 * single column store, chronologically ordered.
 */
export function buildCorpus(results: ParseResult[], opts: BuildOptions): Corpus {
  const total = results.reduce((sum, r) => sum + r.messages.length, 0);

  const ts = new Float64Array(total);
  const speaker = new Uint16Array(total);
  const kind = new Uint8Array(total);
  const textOff = new Uint32Array(total + 1);

  const speakers: string[] = [];
  const speakerIndex = new Map<string, number>();

  // Exports are chronological within a file, so the common case is already
  // ordered. Check first and only pay for the sort when it is actually needed —
  // which does happen: split exports, and files users concatenated themselves.
  const flat = results.flatMap((r) => r.messages);
  for (let i = 1; i < flat.length; i++) {
    if (flat[i].ts < flat[i - 1].ts) {
      // Array.prototype.sort is stable, so same-second messages keep their
      // exported order.
      flat.sort((a, b) => a.ts - b.ts);
      break;
    }
  }

  const parts: string[] = new Array(total);
  let offset = 0;

  for (let i = 0; i < total; i++) {
    const msg = flat[i];
    ts[i] = msg.ts;
    kind[i] = classify(msg.text, msg.speaker);

    if (msg.speaker === null) {
      speaker[i] = NO_SPEAKER;
    } else {
      let idx = speakerIndex.get(msg.speaker);
      if (idx === undefined) {
        idx = speakers.length;
        if (idx >= NO_SPEAKER) {
          // 65 535 distinct names in one room is not a real chat; fold the tail.
          idx = NO_SPEAKER - 1;
        } else {
          speakers.push(msg.speaker);
          speakerIndex.set(msg.speaker, idx);
        }
      }
      speaker[i] = idx;
    }

    textOff[i] = offset;
    parts[i] = msg.text;
    offset += msg.text.length;
  }
  textOff[total] = offset;

  return {
    roomId: opts.roomId,
    roomName: opts.roomName,
    format: results[0]?.format ?? ("csv" as SourceFormat),
    speakers,
    n: total,
    ts,
    speaker,
    kind,
    textOff,
    text: parts.join(""),
    skippedLines: results.reduce((sum, r) => sum + r.skippedLines, 0),
  };
}

/** Buffers to hand to `postMessage` as transferables. */
export function corpusTransferables(c: Corpus): Transferable[] {
  return [c.ts.buffer, c.speaker.buffer, c.kind.buffer, c.textOff.buffer] as Transferable[];
}
