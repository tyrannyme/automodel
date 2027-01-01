/**
 * Writes docs/contract-2/operations.json: every operation of the contract's second version, as
 * its callers see it. Run it after a change in this folder; a test fails while the file is out
 * of date, and another while it doesn't say the same as operations.md.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { commands, mcp } from "./commands.ts";
import { examples } from "./examples.ts";
import { models } from "./models.ts";
import type { Operation } from "./operation.ts";
import { packs, parts } from "./packs.ts";
import { scenes } from "./scenes.ts";
import { color, int, named, saved, shared, type Schema } from "./shapes.ts";
import { engine, pictures, talk } from "./work.ts";

export const contractFile = fileURLToPath(
  new URL("../../docs/contract-2/operations.json", import.meta.url),
);

const operations = [packs, models, parts, scenes, pictures, talk, engine].flat();

const wait = int(
  { default: 45, minimum: 0, maximum: 45 },
  "How long this call waits. Then a job comes back instead.",
);
const timeout = int({ default: 180, minimum: 1, maximum: 600 }, "Limit for a script.");

const refName = ({ $ref }: Schema): string => $ref.slice("#/definitions/".length);
const isSchema = (value: unknown): value is Schema => !!value && typeof value === "object";

/** Changes every schema inside one, itself last. */
function each(schema: Schema, change: (schema: Schema) => Schema): Schema {
  const inner = (value: Schema) => each(value, change);
  const all = (values: Record<string, Schema>) =>
    Object.fromEntries(Object.entries(values).map(([name, value]) => [name, inner(value)]));
  return change({
    ...schema,
    ...(schema.properties && { properties: all(schema.properties) }),
    ...(isSchema(schema.items) && { items: inner(schema.items) }),
    ...(isSchema(schema.additionalProperties) && {
      additionalProperties: inner(schema.additionalProperties),
    }),
    ...(schema.anyOf && { anyOf: schema.anyOf.map(inner) }),
  });
}

/** An input has no `$ref`, as MCP clients take each tool's schema by itself. */
function whole(schema: Schema): Schema {
  return each(schema, (it) => {
    // What the format says of a field is for one that is saved, whole.
    if (it.properties) {
      const { oneOf: _one, anyOf: _any, dependencies: _needs, minProperties: _least, ...rest } = it;
      if (rest.required?.length === 0) delete rest.required;
      return rest;
    }
    if (it.$ref === "#/definitions/Id") return named(it.description ?? {});
    if (it.$ref === "#/definitions/Color") return color(it.description ?? {});
    if (!it.$ref) return it;
    const { description, ...meant } = shared[refName(it)] ?? saved(refName(it));
    const { $ref: _ref, ...own } = it;
    const kept = meant.type === "object" && description ? { description } : {};
    const all = { ...meant, ...kept, ...own };
    return whole(refName(it) === "Acceptance" ? asGiven(all) : all);
  });
}
/** An acceptance as a caller writes it: with empty lists, and a pivot that leaves out what is usual. */
function asGiven(schema: Schema): Schema {
  const all = each(schema, ({ minItems, ...it }) =>
    minItems && minItems > 1 ? { minItems, ...it } : it,
  );
  const { pivot } = all.properties;
  const { x, y, z, reason } = pivot.properties;
  const usual = {
    x: { ...x, default: "center" },
    y: { ...y, default: "min", description: "min is the base." },
    z: { ...z, default: "center", description: "max is the front." },
    reason,
  };
  return {
    ...all,
    properties: {
      ...all.properties,
      pivot: { ...pivot, required: ["reason"], properties: usual },
    },
  };
}

const limitKeys = ["id", "minLength", "maxLength", "pattern", "format", "null", "also"];

/** Takes out what the shown schema leaves out, by the path of the field. */
function limits(schema: Schema, at: string, found: Record<string, Schema>): void {
  const held = Object.fromEntries(
    limitKeys.filter((key) => key in schema).map((key) => [key, schema[key]]),
  );
  if (Object.keys(held).length) found[at] = { ...found[at], ...held };
  for (const option of schema.anyOf ?? []) limits(option, at, found);
  for (const [name, field] of Object.entries<Schema>(schema.properties ?? {}))
    limits(field, at ? `${at}.${name}` : name, found);
  if (schema.items) limits(schema.items, `${at}[]`, found);
  if (isSchema(schema.additionalProperties)) limits(schema.additionalProperties, `${at}{}`, found);
}
const shown = (schema: Schema): Schema =>
  each(schema, (it) =>
    Object.fromEntries(Object.entries(it).filter(([key]) => !limitKeys.includes(key))),
  );

const isJob = ({ kind }: Operation) => kind !== "read" && kind !== "write";

function inputOf({ pack = "required", input, scripts, jobWith, ...operation }: Operation): Schema {
  const fields: Record<string, Schema> = {
    ...(pack === "required" && { pack: named() }),
    ...(pack === "optional" && { "pack?": named() }),
    ...input,
    ...(scripts && { "timeoutSeconds?": timeout }),
    ...((jobWith || isJob(operation as Operation)) && { "waitSeconds?": wait }),
  };
  const names = Object.keys(fields);
  const required = names.filter((name) => !name.endsWith("?"));
  return whole({
    type: "object",
    properties: Object.fromEntries(
      names.map((name) => [name.replace("?", ""), fields[name] as Schema]),
    ),
    required,
  });
}

function exampleOf(command: string): string {
  const line = examples[command];
  if (!line?.startsWith(command)) throw new Error(`Add an example of ${command} to examples.ts.`);
  return `automodel ${line}`;
}

const nameOf = (command: string) => command.replaceAll(/[ -]/g, "_");

function entry(operation: Operation): Schema {
  const { command, kind, summary, description, pack = "required", changes } = operation;
  const name = nameOf(command);
  const input = inputOf(operation);
  const held: Record<string, Schema> = {};
  limits(input, "", held);
  const only = changes ?? (kind === "read" ? "nothing" : undefined);
  return {
    name,
    summary,
    description,
    kind,
    job: operation.jobWith ?? isJob(operation),
    annotations: {
      readOnlyHint: only === "nothing",
      openWorldHint: !!operation.web,
      ...(only === "adds" && { destructiveHint: false }),
    },
    listed: mcp.listed.includes(name),
    listedFields: operation.listedFields,
    person: operation.person,
    pack,
    cli: {
      path: command,
      positional: operation.words ?? [],
      items: operation.items,
      example: exampleOf(command),
    },
    perOwner: operation.perOwner,
    input: shown(input),
    limits: Object.keys(held).length ? held : undefined,
    rules: operation.rules,
    examples: operation.examples,
    result: operation.result,
    images: operation.images,
    notPassed: operation.notPassed,
  };
}

/** The definitions that `value` names, and those that they name. */
function definitionsOf(value: unknown, found: Record<string, Schema> = {}) {
  if (!isSchema(value)) return found;
  if (typeof value.$ref === "string") {
    const name = refName(value);
    if (!found[name]) {
      found[name] = shared[name] ?? saved(name);
      definitionsOf(found[name], found);
    }
  }
  for (const item of Object.values(value)) definitionsOf(item, found);
  return found;
}

/** What fits on a line stays on one, so that a changed field is a changed line. */
function printed(value: unknown, indent = ""): string {
  const line = JSON.stringify(value).replaceAll(
    /("(?:[^"\\]|\\.)*")|([:,])/g,
    (_all, quoted, mark) => quoted ?? `${mark} `,
  );
  if (line.length + indent.length <= 98 || !isSchema(value)) return line;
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
  const described = operations.map(entry);
  const definitions = definitionsOf([described, { $ref: "#/definitions/Running" }]);
  const value = {
    about: "Written by scripts/contract-2/write.ts. docs/contract-2/README.md says how to read it.",
    operations: described,
    commands: commands.map((it) => ({
      ...it,
      example: exampleOf(it.path),
      input: shown(it.input),
    })),
    mcp,
    definitions: Object.fromEntries(
      Object.entries(definitions).sort(([a], [b]) => a.localeCompare(b)),
    ),
  };
  // Through JSON once, so that fields without a value are gone.
  return `${printed(JSON.parse(JSON.stringify(value)))}\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  fs.writeFileSync(contractFile, contract());
