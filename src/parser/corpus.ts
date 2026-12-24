import { classify } from "./classify";
import { messageText, NO_SPEAKER, SOURCE_RESOLUTION_MS, type Corpus, type ParseResult, type RawMessage, type SourceFormat } from "./types";

export interface BuildOptions {
  roomId: string;
  roomName: string;
  /** Names that already have an index, and keep it. */
  speakers?: readonly string[];
}

const minuteOf = (ts: number) => Math.floor(ts / 60_000) * 60_000;
const sameSaid = (msg: RawMessage) => `${msg.speaker ?? ""}\0${msg.text}`;

function inOrder(messages: RawMessage[]): RawMessage[] {
  // Stable, so messages of one time keep their exported order.
  return messages.some((m, i) => i > 0 && m.ts < messages[i - 1].ts) ? [...messages].sort((a, b) => a.ts - b.ts) : messages;
}

/**
 * Two readings of one moment as one: the nth `ㅋㅋ` of either is the same
 * message. What only `b` has goes next to its neighbours there, so 2,3 and
 * 1,2,3 make 1,2,3.
 */
function mergeMoment(a: RawMessage[], b: RawMessage[], out: RawMessage[]): void {
  const places = new Map<string, number[]>();
  a.forEach((msg, i) => {
    const key = sameSaid(msg);
    const list = places.get(key);
    if (list === undefined) places.set(key, [i]);
    else list.push(i);
  });
  const used = new Map<string, number>();
  const place = b.map((msg) => {
    const key = sameSaid(msg);
    const n = used.get(key) ?? 0;
    used.set(key, n + 1);
    return places.get(key)?.[n] ?? -1;
  });

  let next = 0;
  const upTo = (end: number) => {
    while (next < end) out.push(a[next++]);
  };
  if (place.every((i) => i < 0)) upTo(a.length);
  b.forEach((msg, k) => {
    if (place[k] < 0) out.push(msg);
    else upTo(place[k] + 1);
  });
  upTo(a.length);
}

/** Both lists in order; a message in both counts as often as the list that has it most. */
function mergeOrdered(a: RawMessage[], b: RawMessage[]): RawMessage[] {
  if (a.length === 0) return b;
  if (b.length === 0) return a;
  const out: RawMessage[] = [];
  let [i, j] = [0, 0];
  while (i < a.length && j < b.length) {
    if (a[i].ts < b[j].ts) out.push(a[i++]);
    else if (b[j].ts < a[i].ts) out.push(b[j++]);
    else {
      const [ts, fromA, fromB] = [a[i].ts, i, j];
      while (i < a.length && a[i].ts === ts) i++;
      while (j < b.length && b[j].ts === ts) j++;
      mergeMoment(a.slice(fromA, i), b.slice(fromB, j), out);
    }
  }
  while (i < a.length) out.push(a[i++]);
  while (j < b.length) out.push(b[j++]);
  return out;
}

/**
 * Exporting a room again next month yields a file that repeats this month's
 * messages. A message counts as often as the file that has it most, not as the
 * sum over files — two real ㅋㅋ in the same minute still count as two.
 *
 * A CSV writes seconds where a txt stops at the minute. Messages with seconds
 * are compared by them, and a txt then adds only what its minute has more of.
 */
function withoutOverlap(results: ParseResult[]): { messages: RawMessage[]; format: SourceFormat } {
  if (results.length === 1) return { messages: results[0].messages, format: results[0].format };
  const resolution = (r: ParseResult) => SOURCE_RESOLUTION_MS[r.format];
  const ordered = [...results].sort((a, b) => resolution(a) - resolution(b));
  const files = ordered.map((r) => ({ format: r.format, coarse: resolution(r) > 1_000, messages: inOrder(r.messages) }));

  // A room made of both kinds goes by the coarser one, but still has seconds on some.
  const isExact = (file: (typeof files)[number], msg: RawMessage) => !file.coarse || msg.ts % 60_000 !== 0;
  const exact = files.map((f) => (f.coarse ? f.messages.filter((m) => isExact(f, m)) : f.messages)).reduce(mergeOrdered, []);
  const rough = files.find((f) => f.messages.some((m) => !isExact(f, m)));
  if (rough === undefined) return { messages: exact, format: files[0]?.format ?? "csv" };

  const byMinute = files.map((f) => f.messages.map((m) => (isExact(f, m) ? { ...m, ts: minuteOf(m.ts) } : m))).reduce(mergeOrdered, []);
  const known = new Map<string, number>();
  const keyOf = (msg: RawMessage) => `${minuteOf(msg.ts)}\0${sameSaid(msg)}`;
  for (const msg of exact) known.set(keyOf(msg), (known.get(keyOf(msg)) ?? 0) + 1);
  const rest = exact.length === 0 ? byMinute : byMinute.filter((msg) => {
    const n = known.get(keyOf(msg)) ?? 0;
    if (n > 0) known.set(keyOf(msg), n - 1);
    return n === 0;
  });
  // The room is only as precise as the coarsest file that added to it.
  return rest.length === 0 ? { messages: exact, format: files[0].format } : { messages: [...rest, ...exact], format: rough.format };
}

/**
 * Fold one or more parsed files (a chat exported in parts is normal) into a
 * single column store, chronologically ordered.
 */
export function buildCorpus(results: ParseResult[], opts: BuildOptions): Corpus {
  // Exports are chronological within a file, so the common case is already
  // ordered. Check first and only pay for the sort when it is actually needed —
  // which does happen: split exports, and files users concatenated themselves.
  const { messages, format } = withoutOverlap(results);
  const flat = inOrder(messages);
  const total = flat.length;

  const ts = new Float64Array(total);
  const speaker = new Uint16Array(total);
  const kind = new Uint8Array(total);
  const textOff = new Uint32Array(total + 1);

  const speakers: string[] = [...(opts.speakers ?? [])];
  const speakerIndex = new Map(speakers.map((name, i) => [name, i]));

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
    format,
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

/**
 * Whose name is on a message, by index. A room read again keeps the indices of
 * names only an older parser saw, and those are nobody.
 */
export function presentSpeakers(corpus: Corpus): Set<number> {
  const present = new Set<number>(corpus.speaker);
  present.delete(NO_SPEAKER);
  return present;
}

export function messagesOf(corpus: Corpus): RawMessage[] {
  return Array.from({ length: corpus.n }, (_, i) => ({
    ts: corpus.ts[i],
    speaker: corpus.speaker[i] === NO_SPEAKER ? null : corpus.speakers[corpus.speaker[i]],
    text: messageText(corpus, i),
  }));
}

export interface Extended {
  corpus: Corpus;
  /** messages the room did not have yet */
  added: number;
  /** messages of the new files the room already had */
  overlap: number;
}

/**
 * Add newly exported files to a room that is already there. The room's own
 * messages all stay, since a later export can reach back less far. So do the
 * speaker indices, which the reader's selection is saved by.
 */
export function extendCorpus(base: Corpus, results: ParseResult[]): Extended {
  const kept: ParseResult = {
    format: base.format,
    roomName: base.roomName,
    savedAt: null,
    messages: messagesOf(base),
    skippedLines: base.skippedLines,
  };
  const corpus = buildCorpus([kept, ...results], {
    roomId: base.roomId,
    roomName: base.roomName,
    speakers: base.speakers,
  });
  const added = corpus.n - base.n;
  return { corpus, added, overlap: withoutOverlap(results).messages.length - added };
}

/** Buffers to hand to `postMessage` as transferables. */
export function corpusTransferables(c: Corpus): Transferable[] {
  return [c.ts.buffer, c.speaker.buffer, c.kind.buffer, c.textOff.buffer] as Transferable[];
}
