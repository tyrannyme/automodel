/** What docs/contract-2 has to say, for the runner and for the check of the cases themselves. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { wordsOf } from "../contract/run.ts";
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

// Steps that operations.json has the words of.

const kebab = (name: string) => name.replaceAll(/[A-Z]/g, (it) => `-${it.toLowerCase()}`);
const quoted = (text: string) => text.replaceAll(/[$()*+.?[\\\]^{|}]/g, "\\$&");

/** What help must say of a field, near its flag. */
function nearFlag(name: string, field: Schema, required: boolean): string[] {
  const { items, default: standard } = field;
  return [
    "",
    ...(field.enum ?? items?.enum ?? []),
    ...(standard === undefined || typeof standard === "object" ? [] : [String(standard)]),
    ...(required ? ["required"] : []),
    ...Object.keys(items?.properties ?? field.properties ?? {}),
  ].map(
    (word) =>
      `(?=[^]*--(no-)?${quoted(kebab(name)).replace(/s$/, "s?")}\\b[^]{0,2500}?${quoted(word)})`,
  );
}

function helpSteps(): Record<string, any>[] {
  const file = operationsFile();
  const all: Schema[] = [
    ...(file?.operations ?? []).map(({ cli, ...it }: Schema) => ({ ...it, ...cli })),
    ...(file?.commands ?? []),
  ];
  const tools = all.flatMap(({ name }) => (name?.includes("_") ? [name] : [])).join("|");
  return all.map(({ path: command, example, input, items }) => {
    const list = input.properties[items]?.items;
    const fields = [input, ...(list ? [list] : [])].flatMap(({ properties, required = [] }) =>
      Object.entries<Schema>(properties).flatMap(([name, field]) =>
        nearFlag(name, field, required.includes(name)),
      ),
    );
    return {
      run: [...command.split(" "), "--help"],
      text: `re:^(?![^]*\\b(${tools})\\b)(?=[^]*${quoted(example)})${[...new Set(fields)].join("")}`,
    };
  });
}

/**
 * The steps that a written one stands for. `example` is the example of that command, with its
 * words in capitals taken from `with`. `help` asks every command for its help.
 */
export function stepsOf(step: Record<string, any>): Record<string, any>[] {
  if (step.help) return helpSteps();
  if (!step.example) return [step];
  const { example: command, with: given = {}, ...rest } = step;
  const file = operationsFile();
  const line: string | undefined =
    file?.operations.find(({ cli }: Schema) => cli.path === command)?.cli.example ??
    file?.commands.find(({ path: its }: Schema) => its === command)?.example;
  if (!line) throw new Error(`operations.json has no example of ${command}.`);
  return [{ ...rest, run: wordsOf(line).map((word) => given[word] ?? word) }];
}
