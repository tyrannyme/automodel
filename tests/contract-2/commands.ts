/** What docs/contract-2 has to say, for the runner and for the check of the cases themselves. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Schema } from "../contract/schema.ts";

const docs = fileURLToPath(new URL("../../docs/contract-2/", import.meta.url));

/** operations.json, or nothing while there is none. */
export function operationsFile(): Schema | undefined {
  const file = path.join(docs, "operations.json");
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : undefined;
}

const text = fs.readFileSync(path.join(docs, "operations.md"), "utf8");
const [described, others] = text.split("\n## Commands that aren't operations\n") as [
  string,
  string,
];

/** The operations' commands: the first words of a line that isn't indented, in a block of shapes. */
export const operationCommands = [...described.matchAll(/^```text\n(.*?)^```/gms)].flatMap(
  ([, block]) =>
    [...block!.matchAll(/^([a-z]+)(?: ([a-z][a-z-]*)(?![\w-]*[?:]))?(?= |$)/gm)].map(
      ([, noun, verb]) => (verb ? `${noun} ${verb}` : noun!),
    ),
);

/** The commands of the table that follows. */
export const ownCommands = others
  .slice(0, others.indexOf("\n## "))
  .split("\n")
  .filter((line) => line.startsWith("| `"))
  .flatMap((line) => [...line.split(" | ")[0]!.matchAll(/`([a-z]+(?: [a-z]+)?)/g)])
  .map(([, command]) => command!);

const commands = new Set([...operationCommands, ...ownCommands]);

/** The command that a line starts with, if there is one. */
export const commandIn = (words: string[]): string | undefined =>
  [words.slice(0, 2).join(" "), words[0]!].find((command) => commands.has(command));
