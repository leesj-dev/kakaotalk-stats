import type { SourceFormat } from "../parser";

export interface ProgressUpdate {
  stage: string;
  done: number;
  total: number;
}

export type ProgressFn = (update: ProgressUpdate) => void;

export interface InputFile {
  name: string;
  buffer: ArrayBuffer;
}

export interface PrepareInput {
  /** One room. Split exports are several files. */
  files: InputFile[];
  roomId: string;
  /** Only set when detection came back unsure and the reader picked. */
  format?: SourceFormat;
  /** The saved room these files are added to, instead of becoming one of their own. */
  into?: string;
}

export interface SpeakerSummary {
  index: number;
  name: string;
  messages: number;
  /** Heuristic hint only — the reader decides. */
  looksLikeBot: boolean;
}

export interface Prepared {
  roomId: string;
  roomName: string;
  format: SourceFormat;
  formatLabel: string;
  totalMessages: number;
  firstTs: number;
  lastTs: number;
  speakers: SpeakerSummary[];
  warning: string | null;
  /** Set when the files are being added to a saved room. */
  update: {
    added: number;
    overlap: number;
    knownSpeakers: number;
    /** messages an older parser had read, which the files were read again in place of */
    replaced: number;
  } | null;
}
