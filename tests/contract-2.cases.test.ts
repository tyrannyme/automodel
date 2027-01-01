import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  commandIn,
  operationCommands,
  operationsFile,
  ownCommands,
  stepsOf as written,
} from "./contract-2/commands.ts";
import { isJson, stepChecker } from "./contract-2/fits.ts";
import type { Schema } from "./contract/schema.ts";

type Json = Record<string, any>;

const root = path.join(import.meta.dirname, "..");
const folder = path.join(root, "tests/contract-2/cases");
const cases = fs.readdirSync(folder).flatMap((file) =>
  (JSON.parse(fs.readFileSync(path.join(folder, file), "utf8")) as Json[]).map((item): Json => ({
    ...item,
    steps: item.steps.flatMap((step: Json) => written(step)),
    name: `${path.parse(file).name}: ${item.name}`,
  })),
);

/** The steps of a case, also those that run together. */
const stepsOf = (item: Json): Json[] =>
  item.steps.flatMap((step: Json) => [step, ...(step.together ?? [])]);

/** Calls `check` for each step, and gathers what it finds wrong. */
function wrongs(check: (step: Json, item: Json) => string[]): string[] {
  return cases.flatMap((item) =>
    stepsOf(item).flatMap((step) =>
      check(step, item).map(
        (what) => `${item.name}, ${step.call ?? [step.run].flat().join(" ")}: ${what}`,
      ),
    ),
  );
}

/** Every text in a value, with the names of its fields. */
function texts(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([name, item]) => [
    ...(Array.isArray(value) ? [] : [name]),
    ...texts(item),
  ]);
}

/** The JSON in a command line: a word of its own, or what a flag has after its `=`. */
const jsonIn = (run: string[]): string[] =>
  run.map((word) => word.replace(/^--[a-z-]+=/, "")).filter(isJson);

test("a case has its own name, and steps that do something", () => {
  assert.equal(new Set(cases.map(({ name }) => name)).size, cases.length);
  const kinds = ["run", "mcp", "write", "together", "start", "finish", "gone", "kill"];
  assert.deepEqual(
    wrongs((step) => (kinds.some((kind) => kind in step) ? [] : [JSON.stringify(step)])),
    [],
  );
});

test("each command is in docs/contract-2/operations.md", () => {
  const nouns = operationCommands.map((command) => command.split(" ")[0]!);
  const known = new Set([...nouns, "library", "help", "--help", "--version"]);
  const tools = new Set([
    ...operationCommands.map((command) => command.replaceAll(/[ -]/g, "_")),
    "guide",
    "find_tools",
    "call_tool",
  ]);
  assert.deepEqual(
    wrongs(({ run, call, error, text }) => {
      if (error === "bad_input") return [];
      if (call) return tools.has(call) ? [] : ["there is no such tool"];
      // A line that an answer gave is the program's to get right.
      if (!Array.isArray(run) || commandIn(run) || (text && known.has(run[0]))) return [];
      return ["there is no such command"];
    }),
    [],
  );
});

test("each operation and command has a case", () => {
  const seen = new Set(
    cases.flatMap(stepsOf).flatMap(({ run, call, error }) => {
      if (error) return [];
      if (Array.isArray(run)) return [commandIn(run)];
      return [operationCommands.find((command) => command.replaceAll(/[ -]/g, "_") === call)];
    }),
  );
  // `open` brings up the app, `engine` runs until it is stopped, and `mcp` is what the sessions use.
  const left = ["open", "engine", "mcp"];
  assert.deepEqual(
    [...operationCommands, ...ownCommands].filter(
      (command) => !seen.has(command) && !left.includes(command),
    ),
    [],
  );
});

test("each example of a command has a case", () => {
  const used = new Set(
    fs
      .readdirSync(folder)
      .flatMap((file) => JSON.parse(fs.readFileSync(path.join(folder, file), "utf8")) as Json[])
      .flatMap(({ steps }) => steps.map(({ example }: Json) => example)),
  );
  // `mcp` and `engine` run on, and `open` brings up the app.
  const left = ["mcp", "engine", "open"];
  const { operations = [], commands = [] } = operationsFile() ?? {};
  const all = [
    ...operations.map(({ cli }: Schema) => cli.path),
    ...commands.map((it: Schema) => it.path),
  ];
  assert.deepEqual(
    all.filter((command) => !used.has(command) && !left.includes(command)),
    [],
  );
});

test("JSON given to flags can be read", () => {
  assert.deepEqual(
    wrongs(({ run, stdin, error }) => {
      if (!Array.isArray(run) || error === "bad_input") return [];
      return [...jsonIn(run), ...(stdin && isJson(stdin) ? [stdin] : [])]
        .filter((text) => {
          try {
            JSON.parse(text);
            return false;
          } catch {
            return true;
          }
        })
        .map((text) => `this is no JSON: ${text}`);
    }),
    [],
  );
});

test("what a step uses was saved before", () => {
  const wrong = cases.flatMap(({ name, steps }) => {
    const known = new Set(["folder", "library", "userData", "tomorrow"]);
    return (steps as Json[]).flatMap((step, index) => {
      const used = texts(step).flatMap((text) => [...text.matchAll(/\$\{(\w+)\}/g)]);
      const missing = used.map(([, key]) => key!).filter((key) => !known.has(key));
      for (const { save = {} } of [step, ...(step.together ?? [])])
        for (const key of Object.keys(save)) known.add(key);
      return missing.map((key) => `${name}, step ${index + 1}: nothing saved ${key}`);
    });
  });
  assert.deepEqual(wrong, []);
});

test("files that are copied are there", () => {
  const paths = cases
    .flatMap(stepsOf)
    .flatMap(({ write = {}, files = {} }) => [...Object.values(write), ...Object.values(files)])
    .flatMap((item: any) => [item?.copy, item?.like])
    .filter(Boolean);
  assert.deepEqual(
    paths.filter((file) => !fs.existsSync(path.join(root, file))),
    [],
  );
});

test("names are those of the contract: no field or flag is an ID", () => {
  const old = /\b((?!requestId)[a-z]\w*Ids?|\w*[rR]evision\w*)\b|^--[a-z-]+-ids?$|^--.*revision/;
  const files = fs.readdirSync(folder).flatMap((file) =>
    // A release's files have names of their own.
    texts(
      JSON.parse(fs.readFileSync(path.join(folder, file), "utf8"), (key, value) =>
        key === "inside" ? undefined : value,
      ),
    )
      .filter((text) => old.test(text))
      .map((text) => `${file}: ${text}`),
  );
  assert.deepEqual(files, []);
});

test("every pattern is one that JavaScript knows", () => {
  const broken = cases.flatMap((item) =>
    texts(item)
      .filter((text) => text.startsWith("re:"))
      .flatMap((text) => {
        try {
          new RegExp(text.slice(3), "s");
          return [];
        } catch (error) {
          return [`${item.name}: ${(error as Error).message}`];
        }
      }),
  );
  assert.deepEqual(broken, []);
});

const contract = operationsFile();

test(
  "words, flags, inputs and answers are what operations.json says",
  {
    skip: !contract && "docs/contract-2/operations.json isn't there yet",
  },
  () => {
    const misfits = stepChecker(contract!);
    assert.deepEqual(
      wrongs((step, item) => misfits(step, { ...item.env, ...step.env })),
      [],
    );
  },
);
