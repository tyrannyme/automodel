/**
 * Holds a program to docs/contract-2: `node tests/contract-2/run.ts --command PROGRAM`.
 * tests/contract runs the cases; README.md says how to write one.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { errorCodes, operationFinder, runFromShell, type Contract } from "../contract/run.ts";
import type { Schema } from "../contract/schema.ts";
import { commandIn, operationCommands, operationsFile, stepsOf } from "./commands.ts";

const file = operationsFile();
const operations: Schema[] = file?.operations ?? [];
const byWords = operationFinder(operations);
const byName = new Map(operations.map((item) => [item.name as string, item]));
/** Commands whose answers couldn't be held to a shape. */
const shapeless = new Set<string>();

const noted = (found: Schema | undefined, command: string | undefined) => {
  if (!found && command && operationCommands.includes(command)) shapeless.add(command);
  return found;
};

/** Where in an answer there is a `null`. */
function nulls(value: unknown, at = "answer"): string[] {
  if (value === null) return [at];
  if (typeof value !== "object") return [];
  return Object.entries(value).flatMap(([name, item]) => nulls(item, `${at}.${name}`));
}

/** Processes that got the case's variables from the runner, or have a file open in its folder. */
function left(place: string): number[] | undefined {
  if (process.platform !== "linux") return undefined;
  const belongs = (pid: number) => {
    try {
      if (fs.readFileSync(`/proc/${pid}/environ`, "utf8").includes(place)) return true;
      return fs.readdirSync(`/proc/${pid}/fd`).some((name) => {
        try {
          return fs.readlinkSync(`/proc/${pid}/fd/${name}`).startsWith(place);
        } catch {
          return false;
        }
      });
    } catch {
      // It ended, or it is somebody else's.
      return false;
    }
  };
  return fs
    .readdirSync("/proc")
    .map(Number)
    .filter((pid) => pid > 0 && pid !== process.pid && belongs(pid));
}

export const contract: Contract = {
  folder: fileURLToPath(new URL(".", import.meta.url)),
  operations,
  definitions: file?.definitions ?? {},
  library: "library",
  job: "job",
  inOrder: true,
  steps: stepsOf,
  left,
  operationOf: (words) => noted(byWords(words), commandIn(words)),
  toolOf: (name) =>
    noted(
      byName.get(name),
      operationCommands.find((command) => command.replaceAll(/[ -]/g, "_") === name),
    ),
  commandOf: (words) => commandIn(words) ?? words[0]!,
  lacks(need, checks) {
    if (need === "linux") return process.platform === "linux" ? undefined : "It needs Linux.";
    if (need === "godot") {
      const godot = checks.find(({ name }) => name === "Godot");
      return godot?.ok ? undefined : (godot?.detail ?? "`doctor` has no check called Godot.");
    }
    const drawing = checks.find(({ name }) => name === "Renderer");
    if (need === "no renderer") return drawing?.ok ? "There is a renderer." : undefined;
    if (need !== "renderer") throw new Error(`No case can need ${need}.`);
    if (!drawing) return "`doctor` has no check called Renderer.";
    return drawing.ok ? undefined : `${drawing.detail} ${drawing.next ?? ""}`.trim();
  },
  check(answer, say) {
    for (const at of nulls(answer)) say(`${at} is null`);
    if (!Array.isArray(answer?.items)) return;
    for (const { error } of answer.items) {
      if (error === undefined) continue;
      if (!errorCodes.includes(error.code) || typeof error.message !== "string")
        say(`an item's error is ${JSON.stringify(error)}`);
    }
    const { length } = answer.items;
    if (length > 200) say(`there are ${length} items in one answer`);
    if (answer.total < length) say(`total is ${answer.total}, with ${length} items`);
  },
  notes: () =>
    file
      ? shapeless.size
        ? [`operations.json has no shape for ${[...shapeless].join(", ")}.`]
        : []
      : ["No answer was held to its shape: docs/contract-2/operations.json isn't there yet."],
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await runFromShell(contract);
