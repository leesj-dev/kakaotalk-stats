import type { View } from "./view";

/** A lull longer than this ends the conversation and starts a new one. */
export const SESSION_GAP_MS = 30 * 60 * 1000;

/**
 * A reply has to be a reply. Past this gap the next message is a fresh
 * conversation, not a slow answer.
 *
 * v1 had no cap at all: it measured "minutes since the previous message within
 * the same calendar day", so a message 14 hours later counted as an 840-minute
 * reply, and a reply that crossed midnight came out negative and was clamped to
 * zero while still counting toward the average.
 */
export const REPLY_CAP_MS = 3 * 60 * 60 * 1000;

export interface Sessions {
  /** offsets into `view.idx`; session s spans [start[s], start[s+1]) */
  start: Uint32Array;
  count: number;
}

export function findSessions(view: View, gapMs = SESSION_GAP_MS): Sessions {
  const { idx, corpus } = view;
  const starts: number[] = [];
  for (let k = 0; k < idx.length; k++) {
    if (k === 0 || corpus.ts[idx[k]] - corpus.ts[idx[k - 1]] > gapMs) starts.push(k);
  }
  starts.push(idx.length); // sentinel end
  return { start: Uint32Array.from(starts), count: Math.max(0, starts.length - 1) };
}

export interface SessionRoles {
  /** speaker index → how many conversations they opened */
  opener: Uint32Array;
  /** speaker index → how many they had the last word in */
  closer: Uint32Array;
  /** total conversations */
  sessions: number;
  /** mean messages per conversation */
  meanLength: number;
  /** mean wall-clock duration of a conversation, ms */
  meanDurationMs: number;
}

export function sessionRoles(view: View, sessions: Sessions, speakerCount: number): SessionRoles {
  const opener = new Uint32Array(speakerCount);
  const closer = new Uint32Array(speakerCount);
  let lengthTotal = 0;
  let durationTotal = 0;

  for (let s = 0; s < sessions.count; s++) {
    const from = sessions.start[s];
    const to = sessions.start[s + 1] - 1;
    if (to < from) continue;
    opener[view.corpus.speaker[view.idx[from]]]++;
    closer[view.corpus.speaker[view.idx[to]]]++;
    lengthTotal += to - from + 1;
    durationTotal += view.corpus.ts[view.idx[to]] - view.corpus.ts[view.idx[from]];
  }

  return {
    opener,
    closer,
    sessions: sessions.count,
    meanLength: sessions.count === 0 ? 0 : lengthTotal / sessions.count,
    meanDurationMs: sessions.count === 0 ? 0 : durationTotal / sessions.count,
  };
}
