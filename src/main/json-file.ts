import fs from "node:fs";
import path from "node:path";
import { CatkitError } from "../shared/errors.ts";
import { stagedName } from "./staged-name.ts";

/** A file that is there but says nothing CatKit can trust. It is left as it is. */
export const damagedFile = (file: string, problem: string, next: string) =>
  new CatkitError("damaged", `${file} can't be read: ${problem}.`, next);

/** Where the JSON breaks, without the text around it: that may be a key. */
function jsonProblem(text: string, error: SyntaxError): string {
  if (!text.trim()) return "it is empty";
  const where = /line \d+ column \d+/.exec(error.message)?.[0];
  return `it isn't valid JSON${where ? `, at ${where}` : ""}`;
}

/**
 * Reads a file that records work, a decision or money. A missing one is undefined. A damaged
 * one is an error, which says with `next` how to repair it: taken for a missing one, it would
 * be replaced with the defaults.
 */
export function readJson<T>(file: string, next: string): T | undefined {
  let text: string;
  try {
    text = patiently(() => fs.readFileSync(file, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  try {
    return JSON.parse(text) as T;
  } catch (error) {
    throw damagedFile(file, jsonProblem(text, error as SyntaxError), next);
  }
}

/** Reads what can be made again, such as how to reach an engine: damaged is as good as missing. */
export function readDisposable<T>(file: string): T | undefined {
  try {
    return readJson<T>(file, "");
  } catch (error) {
    if (error instanceof CatkitError) return undefined;
    throw error;
  }
}

/**
 * Whole or not at all, and only this user may read it: these files hold tokens and approvals.
 * It is on the disk before it takes its place, so a power cut leaves the old file or the new one.
 * Without `flush` it can leave an empty one, which is fine for work under way.
 */
export function writeJson(file: string, value: unknown, flush = true): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const staged = stagedName(file);
  try {
    fs.writeFileSync(staged, `${JSON.stringify(value, null, 1)}\n`, { mode: 0o600, flush });
    replaceFile(staged, file);
  } finally {
    fs.rmSync(staged, { force: true });
  }
}

/**
 * Windows refuses to replace a file another process has open, and to open one that is being
 * replaced or deleted. Both pass within moments.
 */
function patiently<T>(act: () => T): T {
  for (let attempt = 1; ; attempt += 1)
    try {
      return act();
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (attempt === 10 || !["EPERM", "EACCES", "EBUSY"].includes(code ?? "")) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10 * attempt);
    }
}

export const replaceFile = (from: string, to: string): void =>
  patiently(() => fs.renameSync(from, to));
