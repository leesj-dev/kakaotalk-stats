import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildReport, createTokenizer, REPORT_SCHEMA } from "../src/analysis";
import { NOUNS_SCHEMA, packNouns } from "../src/analysis/nouns";
import { buildCorpus, detectFormat, messagesOf, PARSER_SCHEMA, parseWithFormat, type Corpus } from "../src/parser";
import * as fixtures from "./fixtures";

// Exports are read in local time, and the results hold epoch times.
process.env.TZ = "Asia/Seoul";

/**
 * Browsers keep what an earlier build worked out, and drop it only when a
 * schema number changes. These tests notice when the results changed and the
 * number did not. `schema.lock.json` holds the results each number stands for;
 * after bumping one, `npm run schema:lock` records the new ones.
 */
type Part = "parser" | "nouns" | "report";
interface Lock {
  schema: Record<Part, number>;
  hash: Record<Part, string>;
}

/** Any of these changing makes the browser drop the saved result. */
const COVERED_BY: Record<Part, Part[]> = {
  parser: ["parser"],
  nouns: ["parser", "nouns"],
  report: ["parser", "nouns", "report"],
};
const CONSTANT: Record<Part, string> = { parser: "PARSER_SCHEMA", nouns: "NOUNS_SCHEMA", report: "REPORT_SCHEMA" };

/**
 * The number to bump when results moved while all that cover them stood still.
 * Only the first in line: bumping it covers everything made from it.
 */
function forgotten(lock: Lock, now: Lock): string | null {
  const part = (Object.keys(COVERED_BY) as Part[]).find(
    (part) => lock.hash[part] !== now.hash[part] && COVERED_BY[part].every((p) => lock.schema[p] === now.schema[p]),
  );
  return part === undefined ? null : CONSTANT[part];
}

/** The last digits of a float differ between machines, and mean nothing. */
function plain(_key: string, value: unknown): unknown {
  if (typeof value === "number") return Number.isFinite(value) ? Number(value.toPrecision(10)) : String(value);
  if (ArrayBuffer.isView(value)) return [...(value as Uint32Array)];
  if (value instanceof Map || value instanceof Set) return [...value];
  return value;
}
const hashOf = (value: unknown) => createHash("sha256").update(JSON.stringify(value, plain)).digest("hex").slice(0, 16);

function corpora(): Corpus[] {
  const sample = readFileSync(new URL("../public/sample-chat.csv", import.meta.url), "utf8");
  const texts = [fixtures.ANDROID, fixtures.IOS, fixtures.PC_TXT, fixtures.CSV, fixtures.IOS_EN, sample];
  return texts.map((text, i) =>
    buildCorpus([parseWithFormat(text, detectFormat(text)!.format)], { roomId: `r${i}`, roomName: "방" }),
  );
}

async function current(): Promise<Lock> {
  const rooms = corpora();
  const parser = hashOf(rooms.map(messagesOf));

  const tokenizer = await createTokenizer();
  // The rule-based stand-in would record results nobody's browser keeps.
  expect(tokenizer.mode).toBe("morph");
  try {
    const reports = rooms.map((room) => buildReport(room, { tokenizer }));
    return {
      schema: { parser: PARSER_SCHEMA, nouns: NOUNS_SCHEMA, report: REPORT_SCHEMA },
      hash: { parser, nouns: hashOf(rooms.map(packNouns)), report: hashOf(reports) },
    };
  } finally {
    tokenizer.release();
  }
}

const LOCK = new URL("./schema.lock.json", import.meta.url);

describe("saved results", () => {
  it("get a new schema number whenever they change", { timeout: 60_000 }, async () => {
    const now = await current();
    const lock = existsSync(LOCK) ? (JSON.parse(readFileSync(LOCK, "utf8")) as Lock) : null;
    if (lock !== null) {
      const name = forgotten(lock, now);
      // oxlint-disable-next-line vitest/no-conditional-expect -- nothing to compare before the first lock
      expect(
        name,
        `결과가 바뀌었지만 버전이 그대로입니다. ${name} 값을 올린 뒤 npm run schema:lock을 실행하세요.`,
      ).toBeNull();
    }
    if (process.env.SCHEMA_LOCK === "update") writeFileSync(LOCK, `${JSON.stringify(now, null, 2)}\n`);
    // oxlint-disable-next-line vitest/no-conditional-expect -- the run either records or compares
    else expect(now, "버전이 바뀌었습니다. npm run schema:lock을 실행해 새 결과를 기록하세요.").toEqual(lock);
  });

  it("are covered by the number of everything they are made from", () => {
    const lock: Lock = { schema: { parser: 1, nouns: 1, report: 1 }, hash: { parser: "a", nouns: "a", report: "a" } };
    const after = (hash: Partial<Lock["hash"]>, schema: Partial<Lock["schema"]> = {}): Lock => ({
      schema: { ...lock.schema, ...schema },
      hash: { ...lock.hash, ...hash },
    });
    expect(forgotten(lock, after({}))).toBeNull();
    expect(forgotten(lock, after({ report: "b" }))).toBe("REPORT_SCHEMA");
    expect(forgotten(lock, after({ report: "b" }, { report: 2 }))).toBeNull();
    expect(forgotten(lock, after({ nouns: "b", report: "b" }, { nouns: 2 }))).toBeNull();
    expect(forgotten(lock, after({ parser: "b", report: "b" }, { report: 2 }))).toBe("PARSER_SCHEMA");
    expect(forgotten(lock, after({ parser: "b", nouns: "b", report: "b" }, { parser: 2 }))).toBeNull();
  });
});
