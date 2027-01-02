import { AjvJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/ajv";
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { contract, contractFile } from "../scripts/contract-2/write.ts";

type Schema = Record<string, any>;
const read = (file: string) => fs.readFileSync(new URL(`../docs/${file}`, import.meta.url), "utf8");
const written = JSON.parse(contract());
const operations: Schema[] = written.operations;
const byName = new Map(operations.map((operation) => [operation.name as string, operation]));
const definitions: Record<string, Schema> = written.definitions;

test("docs/contract-2/operations.json is what its source writes", () => {
  assert.ok(fs.readFileSync(contractFile, "utf8") === contract(), "Run `pnpm contract-2`.");
});

/** Every object in a value, with its path. */
function* objects(value: unknown, at = ""): Generator<[string, Schema]> {
  if (!value || typeof value !== "object") return;
  yield [at, value];
  for (const [key, item] of Object.entries(value)) yield* objects(item, `${at}/${key}`);
}

test("every $ref names a definition, and an input has none", () => {
  for (const [at, { $ref }] of objects(written))
    if (typeof $ref === "string") assert.ok(definitions[$ref.split("/").pop()!], `${at}: ${$ref}`);
  for (const { name, input } of operations)
    assert.ok(!JSON.stringify(input).includes('"$ref"'), name);
});

// operations.md. A shape there is `{ field, field?: SHAPE }`, `[SHAPE]`, `Page<SHAPE>`, the name of
// another, `SHAPE and SHAPE`, or words, which say nothing about fields.

interface Field {
  optional: boolean;
  takesNull: boolean;
  shape: string;
  value?: string | undefined;
}

/** Cuts a text where `cut` matches outside of brackets and quotes. */
function split(source: string, cut: RegExp): string[] {
  const parts = [""];
  let depth = 0;
  for (let at = 0; at < source.length;) {
    cut.lastIndex = at;
    const found = depth ? null : cut.exec(source);
    if (found) {
      parts.push("");
      at += found[0].length;
      continue;
    }
    if ("{[<".includes(source[at]!)) depth++;
    if ("}]>".includes(source[at]!)) depth--;
    parts[parts.length - 1] += source[at++];
  }
  return parts.map((part) => part.trim()).filter(Boolean);
}

function fieldOf(source: string): [string, Field] {
  const [, name, optional, takesNull, rest = ""] =
    /^[¹²³]?(\w+)(\?)?(\|null)?(?![\w|])([\s\S]*)$/.exec(source) ?? [];
  assert.ok(name, `operations.md: ${source}`);
  const [shape = "", value] = rest.replace(/^:/, "").split(/ = /);
  const nullable = !!takesNull || shape.trim().endsWith("|null");
  return [
    name,
    {
      optional: !!optional,
      takesNull: nullable,
      shape: shape.trim().replace(/\|null$/, ""),
      value: value?.trim(),
    },
  ];
}

const markdown = read("contract-2/operations.md");
const blocks = [...markdown.matchAll(/```text\n([\s\S]*?)```/g)].map(([, block]) => block!);
/** The shape at the start of a text. */
function firstShape(source: string): string {
  const closed = (from: number) => {
    let depth = 0;
    for (let at = from; at < source.length; at++) {
      if ("{[<".includes(source[at]!)) depth++;
      if ("}]>".includes(source[at]!) && !--depth) return at + 1;
    }
    return source.length;
  };
  const start = /^(?:Page<|\{)/.test(source) ? closed(0) : /^[^\s]*/.exec(source)![0].length;
  const more = /^\s+and (?=\{)/.exec(source.slice(start));
  return more ? source.slice(0, closed(start + more[0].length)) : source.slice(0, start);
}
const shapes = new Map(
  blocks.flatMap((block) =>
    [...block.matchAll(/^ *([A-Z]\w+) +(?=\{)/gm)].map(
      (found) => [found[1]!, firstShape(block.slice(found.index + found[0].length))] as const,
    ),
  ),
);

/** The fields of a shape, or the shape of a list's items, or neither when it is words. */
function parsed(shape: string): { fields?: Map<string, Field>; items?: string } {
  const parts = split(shape, / and |\n\s*and /y);
  if (parts.length > 1)
    return { fields: new Map(parts.flatMap((part) => [...(parsed(part).fields ?? [])])) };
  const [, item] = /^Page<([\s\S]*)>$/.exec(shape) ?? [];
  if (item) return parsed(`{ total, items: [${item}], next? }`);
  if (/^\{[\s\S]*\}$/.test(shape)) {
    const inside = shape.slice(1, -1);
    // Names of the caller's own.
    if (/^\s*[A-Z]+:/.test(inside)) return {};
    return { fields: new Map(split(inside, /,/y).map(fieldOf)) };
  }
  if (/^\[[\s\S]*\]$/.test(shape)) {
    const items = split(shape.slice(1, -1), /,/y);
    return items.length === 1 ? { items: items[0]! } : {};
  }
  return shapes.has(shape) ? parsed(shapes.get(shape)!) : {};
}

const deref = (schema: Schema): Schema =>
  schema.$ref ? deref(definitions[schema.$ref.split("/").pop()]!) : schema;
const marked = (names: Iterable<string>, optional: (name: string) => boolean) =>
  [...names].map((name) => name + (optional(name) ? "?" : "")).sort();

/** Fails unless the schema has the fields that the shape has, all the way down. */
function same(shape: string, given: Schema, at: string, limits?: Schema, path = "") {
  const schema = deref(given);
  const { fields, items } = parsed(shape);
  if (items !== undefined && schema.items)
    same(items, schema.items, `${at}[]`, limits, `${path}[]`);
  const word = /^[a-z][\w-]*(\|[a-z][\w-]*)+$/.test(shape) && shape.split("|");
  if (word && schema.enum) assert.deepEqual([...schema.enum].sort(), word.sort(), at);
  const kinds: Record<string, string> = { int: "integer", bool: "boolean", number: "number" };
  if (kinds[shape]) assert.equal(schema.type, kinds[shape], at);
  if (!fields) return;
  assert.deepEqual(
    marked(Object.keys(schema.properties ?? {}), (name) => !schema.required?.includes(name)),
    marked(fields.keys(), (name) => fields.get(name)!.optional),
    at,
  );
  for (const [name, field] of fields) {
    const inner = path ? `${path}.${name}` : name;
    const its = schema.properties[name];
    same(field.shape, its, `${at}.${name}`, limits, inner);
    if (!limits) continue;
    assert.equal(!!limits[inner]?.null, field.takesNull, `${at}.${name} takes null`);
    if (path === "")
      assert.equal(
        field.value && JSON.stringify(its.default),
        field.value && (/^[\d."]|^true$/.test(field.value) ? field.value : `"${field.value}"`),
        `${at}.${name}'s default`,
      );
  }
}

/** What comes after the fields: `listed, no pack, read`. */
const about = /^(listed|no pack|pack may|a person's|read|write|job(?=[,.]|$))\b/;
const described = blocks
  .flatMap((block) => block.split(/^(?=[a-z])/m))
  .filter((entry) => /^[a-z]/.test(entry))
  .map((entry) => {
    const [head = "", ...rest] = entry.split("→");
    const pieces = split(head, /\s{2,}/y);
    const how = pieces.filter((piece) => about.test(piece)).join(", ");
    const [first = "", ...lines] = pieces.filter((piece) => !about.test(piece));
    const names = [...byName.values()].filter(({ cli }) => `${first} `.startsWith(`${cli.path} `));
    const command = names.sort((a, b) => b.cli.path.length - a.cli.path.length)[0]?.cli.path;
    const source = [first.slice(command?.length ?? 0), ...lines].join(" ");
    return { first, command, source, how, answer: rest.join("→").trim() };
  });
const commandOf = new Map(described.map((it) => [it.command, it]));

test("operations.md has the same operations", () => {
  assert.deepEqual(
    described.filter(({ command }) => !command),
    [],
  );
  assert.deepEqual(
    described.map(({ command }) => command).sort(),
    operations.map(({ cli }) => cli.path).sort(),
  );
  for (const { name, cli } of operations) assert.equal(name, cli.path.replaceAll(/[ -]/g, "_"));
});

test("operations.md has the same fields, words and defaults", async (t) => {
  for (const operation of operations)
    await t.test(operation.cli.path, () => {
      const { source, how, answer } = commandOf.get(operation.cli.path)!;
      const fields = split(source, /\s+(?=[¹²³]?\w+(?:[?:|]|\s|$))(?<![:=]\s*)/y);
      // Those that operations.md gives to all operations of a kind.
      const has = (name: string) => fields.some((field) => fieldOf(field)[0] === name);
      const add = (field: string, when: boolean) =>
        when && !has(field.replace("?", "")) && fields.push(field);
      const isJob = /\bjob\b/.test(how);
      add(/pack may/.test(how) ? "pack?" : "pack", !/no pack/.test(how));
      add("waitSeconds?", isJob);
      add("timeoutSeconds?", /^model (build|refine|query)$/.test(operation.cli.path));
      add("overwrite?", has("to"));
      same(`{ ${fields.join(", ")} }`, operation.input, operation.name, operation.limits ?? {});

      assert.equal(operation.listed, /\blisted\b/.test(how), "listed");
      assert.equal(!!operation.person, /a person's/.test(how), "person");
      assert.equal(!!operation.job, isJob, "job");
      assert.equal(operation.cli.items, /Items: (\w+)/.exec(how)?.[1], "items");
      assert.equal(
        operation.pack,
        /no pack/.test(how) ? "none" : /pack may/.test(how) ? "optional" : "required",
      );
      const words = [...source.matchAll(/([¹²³])(\w+)/g)].sort(
        ([, a], [, b]) => "¹²³".indexOf(a!) - "¹²³".indexOf(b!),
      );
      assert.deepEqual(
        operation.cli.positional,
        words.map(([, , name]) => name),
      );

      const as = /^as ([a-z]+ [a-z]+)/.exec(answer)?.[1];
      if (operation.result === "job") return;
      same(firstShape(as ? commandOf.get(as)!.answer : answer), operation.result, "answer");
    });
});

test("shapes of operations.md have the fields of the definitions", () => {
  for (const [name, shape] of shapes)
    // A Look is what scene arrange takes. A saved one has all of its fields.
    if (name !== "Look" && definitions[name] && parsed(shape).fields)
      same(shape, definitions[name], name);
  const running = /A job that still runs is `(\{.*?\})`/.exec(markdown)![1]!;
  same(running, definitions.Running!, "Running");
});

/** Every text that callers read, with where it is. */
const prose = [...objects(written)]
  .flatMap(([at, value]) =>
    Object.entries(value).map(([key, item]) => [`${at}/${key}`, item as string] as const),
  )
  .filter(([, item]) => typeof item === "string")
  .filter(([at]) => /\/(description|summary|instructions|images|notPassed|rules\/\d+)$/.test(at));

test("texts name only tools and fields that exist", () => {
  const tools = new Set([...byName.keys(), ...written.mcp.own.map(({ name }: Schema) => name)]);
  // Codes of errors, and examples of the caller's own names.
  const others = new Set([
    "checks_failed",
    "bad_input",
    "needs_person",
    "chess_pieces",
    "wood_planks",
  ]);
  const fields = new Set(
    [...objects(written)].flatMap(([, { properties }]) => Object.keys(properties ?? {})),
  );
  for (const [at, value] of prose) {
    for (const [name] of value.matchAll(/\b[a-z]+(?:_[a-z]+)+\b/g))
      assert.ok(tools.has(name) || others.has(name), `${at}: ${name}`);
    for (const [, name, input] of value.matchAll(/\b([a-z]+(?:_[a-z]+)+) \{ (\w+)/g))
      if (byName.has(name!))
        assert.ok(byName.get(name!)!.input.properties[input!], `${at}: ${input}`);
    // Words with a capital inside are fields.
    for (const [name] of value.matchAll(/(?<![\w.])[a-z]+[A-Z][a-zA-Z]+\b/g))
      assert.ok(fields.has(name) || ["glTF", "sRGB"].includes(name), `${at}: ${name}`);
  }
  for (const name of written.mcp.listed) assert.ok(tools.has(name), name);
  for (const { name, listedFields = [], cli, input } of operations) {
    for (const field of listedFields) assert.ok(input.properties[field], `${name}: ${field}`);
    const item = cli.items && input.properties[cli.items].items.properties;
    for (const field of cli.positional)
      assert.ok(item?.[field] ?? input.properties[field], `${name}: ${field}`);
  }
});

test("names are what things are called: no field is an ID, and words that say nothing here stay out", () => {
  const fields = new Set(
    [...objects(written)].flatMap(([, { properties }]) => Object.keys(properties ?? {})),
  );
  assert.deepEqual(
    [...fields].filter((name) => /[a-z]Ids?$/.test(name) && name !== "requestId"),
    [],
  );
  for (const [at, value] of prose)
    assert.doesNotMatch(value, /\b(radians?|python|blender|revisions?|null for)\b/i, at);
  for (const [at, { type }] of objects(written))
    assert.ok(![type].flat().includes("null"), `${at} is null`);
});

test("examples fit their schemas", () => {
  const ajv = new AjvJsonSchemaValidator();
  /** Unknown fields are refused, as an engine does. */
  const strict = (schema: Schema): Schema =>
    JSON.parse(JSON.stringify(schema), (_key, value) =>
      value?.properties && value.type === "object"
        ? { ...value, additionalProperties: false }
        : value,
    );
  for (const { name, examples = {}, input } of operations)
    for (const [field, value] of Object.entries(examples)) {
      const result = ajv.getValidator(strict(input.properties[field]) as never)(value);
      assert.ok(result.valid, `${name}.${field}: ${result.errorMessage}`);
    }
});

/** The guide's pages and the skills, with their paths. Without Flesh's own guide, which calls nothing here. */
const pages = fs
  .readdirSync(new URL("../guide/", import.meta.url), { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".md"))
  .map((file) => [
    file,
    fs
      .readFileSync(new URL(`../guide/${file}`, import.meta.url), "utf8")
      .split("\n# Making models with flesh\n")[0],
  ]);

test("the guide calls only tools, commands and fields that there are", () => {
  const own = new Map<string, Schema>(
    [...operations, ...written.mcp.own].map((it) => [it.name, it.input ?? it.inputSchema]),
  );
  const commands: Schema[] = [
    ...operations.map(({ cli, input }) => ({ ...cli, input })),
    ...written.commands,
  ];
  const kebab = (name: string) => name.replaceAll(/[A-Z]/g, (it) => `-${it.toLowerCase()}`);
  const always = ["pack", "as", "library", "input", "json", "text", "images", "wait", "no-wait"];
  for (const [file, text] of pages) {
    for (const [, tool, rest] of text!.matchAll(/`(?!import )([a-z]+(?:_[a-z]+)*) (\{[^`]*)`/g)) {
      const input = own.get(tool!);
      assert.ok(input, `${file}: ${tool}`);
      // Only the fields of the call itself, not those inside of one.
      let inside = rest!.slice(1, -1);
      for (let before = ""; before !== inside;) {
        before = inside;
        inside = inside.replaceAll(/\{[^{}]*\}|\[[^[\]]*\]|"[^"]*"/g, "0");
      }
      for (const [, name] of inside.matchAll(/(?:^|,)\s*(\w+)/g))
        assert.ok(input.properties[name!], `${file}: ${tool} has no ${name}`);
    }
    for (const [line, run] of text!.matchAll(/automodel ([a-z][^`\n]*)/g)) {
      const found = commands
        .filter(({ path }) => `${run} `.startsWith(`${path} `))
        .sort((a, b) => b.path.length - a.path.length)[0];
      assert.ok(found, `${file}: ${line}`);
      const items = found.items && found.input.properties[found.items].items.properties;
      const flags = Object.keys({ ...found.input.properties, ...items }).map(kebab);
      for (const [, flag] of run!.matchAll(/ --([a-z-]+)/g))
        assert.ok(
          [...flags, ...always, "help"].some((name) => name === flag || name === `${flag}s`),
          `${file}: ${found.path} has no --${flag}`,
        );
    }
    assert.doesNotMatch(text!, /\bradians\b|\bZ up\b/i, file);
  }
});
