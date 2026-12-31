/**
 * Writes docs/contract/operations.json: every operation as its callers see it, the rules its
 * input is held to and what it answers. Run it after a change to an operation; a test fails
 * while the file is out of date.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { doctorOperation, guideOperation, openOperation } from "../src/cli/local.ts";
import { ownCommands } from "../src/cli/help.ts";
import { relayFacts } from "../src/cli/relay.ts";
import { objectSchema, withoutTupleItems } from "../src/engine/lib/tool-schema.ts";
import { describeOperation, isJob, type Operation } from "../src/engine/operation.ts";
import { operations } from "../src/engine/operations.ts";
import type { JsonSchema, OperationInfo } from "../src/engine/protocol.ts";
import { answers } from "./contract-results.ts";

export const contractFile = fileURLToPath(
  new URL("../docs/contract/operations.json", import.meta.url),
);

type Json = Record<string, any>;

/** Shared parts, such as an ID or a camera, which `$ref` points to. */
const definitions: Json = {};

/** A result's schema. A tuple is an array of a fixed length, as in the inputs. */
function resultSchema(schema: z.ZodType): Json {
  const made = withoutTupleItems(z.toJSONSchema(schema, { target: "draft-7" })) as Json;
  const { $schema: _schema, definitions: shared, ...result } = made;
  Object.assign(definitions, shared);
  return withoutNoise(result);
}

/** Without what goes without saying, such as the largest whole number as a number's limit. */
function withoutNoise<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withoutNoise) as T;
  if (!value || typeof value !== "object") return value;
  const { allOf, ...others } = value as Json;
  if (allOf?.length === 1 && !Object.keys(others).length) return allOf[0];
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, item]) => Math.abs(Number(item)) !== Number.MAX_SAFE_INTEGER)
      .filter(([key, item]) => !(key === "id" && typeof item === "string"))
      .filter(([key, item]) => key !== "propertyNames" || item.pattern)
      .map(([key, item]) => [key, withoutNoise(item)]),
  ) as T;
}

/** What the input is held to beyond the schema that callers see, by the path of the field. */
function limits(raw: Json, at = "", found: Json = {}): Json {
  const rules: Json = {};
  if (raw.format === "uuid") rules.id = true;
  else if (raw.pattern) rules.pattern = raw.pattern;
  if (raw.format && raw.format !== "uuid") rules.format = raw.format;
  for (const key of ["minLength", "maxLength"]) if (raw[key] !== undefined) rules[key] = raw[key];
  const options: Json[] = raw.anyOf ?? raw.oneOf ?? raw.allOf ?? [];
  if (options.some(({ type }) => type === "null") || [raw.type].flat().includes("null"))
    rules.null = true;
  if (at && Object.keys(rules).length) found[at] = { ...found[at], ...rules };
  for (const option of options) limits(option, at, found);
  for (const [name, field] of Object.entries<Json>(raw.properties ?? {}))
    limits(field, at ? `${at}.${name}` : name, found);
  if (raw.items) for (const item of [raw.items].flat()) limits(item, `${at}[]`, found);
  if (typeof raw.additionalProperties === "object")
    limits(raw.additionalProperties, `${at}{}`, found);
  if (raw.propertyNames?.pattern) found[`${at}{}`] = { name: raw.propertyNames.pattern };
  return found;
}

function entry(operation: Operation): Json {
  const answer = answers[operation.name];
  if (!answer) throw new Error(`scripts/contract-results.ts has no ${operation.name}.`);
  const { inputSchema, examples, ...info } = describeOperation(operation);
  const raw = objectSchema(
    withoutTupleItems(z.toJSONSchema(operation.input, { io: "input", target: "draft-7" })) as Json,
  );
  const held = limits(raw);
  return {
    ...info,
    ...(operation.perOwner && { perOwner: true }),
    job: isJob(operation),
    input: inputSchema,
    ...(Object.keys(held).length && { limits: held }),
    ...(answer.rules && { rules: answer.rules }),
    ...(examples && { examples }),
    result: answer.result === "job" ? "job" : resultSchema(answer.result),
    ...(answer.images && { images: answer.images }),
    ...(answer.notPassed && { notPassed: answer.notPassed }),
  };
}

const command = ({ cli, summary, description, inputSchema }: OperationInfo) => ({
  path: cli.path,
  positional: cli.positional,
  summary,
  description,
  input: inputSchema as JsonSchema,
});

/** What an MCP client is told, and the list's order. A listed tool's fields are the operations' own. */
function mcp(): Json {
  const { protocols, server, tools } = relayFacts(operations.map(describeOperation));
  return {
    protocols,
    instructions: server.instructions,
    listed: tools.map(({ name }) => name),
    own: tools.filter(({ name }) => ["guide", "find_tools", "call_tool"].includes(name)),
  };
}

/** What fits on a line stays on one, so that a changed field is a changed line. */
function printed(value: unknown, indent = ""): string {
  const line = JSON.stringify(value).replaceAll(
    /("(?:[^"\\]|\\.)*")|([:,])/g,
    (_all, quoted, mark) => quoted ?? `${mark} `,
  );
  if (line.length + indent.length <= 98 || !value || typeof value !== "object") return line;
  const inner = `${indent}  `;
  const [open, close, items] = Array.isArray(value)
    ? ["[", "]", value.map((item) => printed(item, inner))]
    : [
        "{",
        "}",
        Object.entries(value).map(
          ([key, item]) => `${JSON.stringify(key)}: ${printed(item, inner)}`,
        ),
      ];
  return `${open}\n${inner}${items.join(`,\n${inner}`)}\n${indent}${close}`;
}

export function contract(): string {
  const known = new Set(operations.map(({ name }) => name));
  const unknown = Object.keys(answers).filter((name) => !known.has(name));
  if (unknown.length) throw new Error(`There is no operation ${unknown.join(", ")}.`);
  const described = operations.map(entry);
  const value = {
    about: "Written by scripts/write-contract.ts. docs/contract/README.md says how to read it.",
    operations: described,
    commands: [...ownCommands, guideOperation, doctorOperation, openOperation].map(command),
    mcp: mcp(),
    definitions: Object.fromEntries(
      Object.entries(definitions)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, schema]) => [name, withoutNoise(schema)]),
    ),
  };
  // Through JSON once, so that fields without a value are gone.
  return `${printed(JSON.parse(JSON.stringify(value)))}\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(path.dirname(contractFile), { recursive: true });
  fs.writeFileSync(contractFile, contract());
}
