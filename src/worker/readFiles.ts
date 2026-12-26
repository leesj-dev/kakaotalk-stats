import {
  decodeBuffer,
  detectFormat,
  isZip,
  parseWithFormat,
  roomNameFromFilename,
  UnknownFormatError,
  unzipTexts,
  type ParseResult,
} from "../parser";
import type { InputFile, PrepareInput, ProgressFn } from "./types";

interface ReadFiles {
  results: ParseResult[];
  /** the files behind `results`, in the same order */
  files: InputFile[];
  /** "" when neither the export nor its file name carries one */
  roomName: string;
  warnings: Set<string>;
}

/** Unzip, decode, detect and parse what the reader picked. */
export async function readFiles(input: PrepareInput, progress?: ProgressFn): Promise<ReadFiles> {
  const results: ParseResult[] = [];
  let roomName: string | null = null;
  const warnings = new Set<string>();

  const files: Array<InputFile & { zipped: boolean }> = [];
  for (const file of input.files) {
    if (isZip(file.buffer)) files.push(...(await unzipTexts(file.buffer)).map((entry) => ({ ...entry, zipped: true })));
    else files.push({ ...file, zipped: false });
  }
  if (files.length === 0) throw new Error("zip 파일 안에 대화 파일이 없습니다.");
  const read: typeof files = [];
  const skipped: string[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    progress?.({ stage: "파일 읽는 중", done: i, total: files.length });

    const { text, encoding } = decodeBuffer(file.buffer);
    const detected = input.format === undefined ? detectFormat(text) : { format: input.format, confidence: 1 };
    progress?.({ stage: "대화 나누는 중", done: i, total: files.length });
    const result = detected === null ? null : parseWithFormat(text, detected.format);
    if (detected === null || result === null || result.messages.length === 0) {
      // The reader picked this file, but not what else a zip happens to hold.
      if (!file.zipped) throw new UnknownFormatError(files.length > 1 ? file.name : undefined);
      skipped.push(file.name);
      continue;
    }
    if (encoding === "euc-kr") {
      warnings.add("오래된 인코딩(EUC-KR) 파일로 읽었습니다. 글자가 깨져 보이면 카카오톡에서 대화를 다시 내보내세요.");
    }
    if (detected.confidence < 0.4) {
      warnings.add("파일 형식을 확신하지 못했습니다. 결과가 이상하면 카카오톡에서 대화를 다시 내보내세요.");
    }
    if (roomName === null && result.roomName !== null) roomName = result.roomName;
    results.push(result);
    read.push(file);
  }
  if (results.length === 0) throw new UnknownFormatError();
  if (skipped.length > 0) {
    const names = skipped.slice(0, 3).join(", ") + (skipped.length > 3 ? ` 외 ${skipped.length - 3}개` : "");
    warnings.add(`zip 안에서 대화로 읽을 수 없는 파일은 건너뛰었습니다: ${names}`);
  }

  if (roomName === null || roomName === "") {
    roomName = roomNameFromFilename(input.files[0]?.name ?? "");
  }

  return { results, files: read, roomName, warnings };
}
