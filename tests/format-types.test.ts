import assert from "node:assert/strict";
import path from "node:path";
import test, { after } from "node:test";

import { API, SymbolFlags, type Type } from "typescript/sync";
import { readSchema, resolved, type Schema } from "./format-schema.ts";

const cwd = path.join(import.meta.dirname, "..");
const api = new API({ cwd });
after(() => api.close());
const snapshot = api.createSnapshot({ openProjects: ["tsconfig.node.json"] });
const { checker } = snapshot.getProjects()[0]!;

function typeOf(file: string, name: string): Type {
  const symbol = checker
    .getExportsOfModule(checker.getSymbolOfSourceFile(path.join(cwd, file))!)
    .find((item) => item.name === name);
  assert.ok(symbol, `${file} exports no ${name}`);
  return checker.getDeclaredTypeOfSymbol(symbol);
}

/** What a type can be, without the undefined of an optional field. */
const choices = (type: Type): readonly Type[] =>
  (type.isUnionType() ? type.getTypes() : [type]).filter(
    (item) => !["undefined", "null"].includes(checker.typeToString(item)),
  );

/** The fields of an object, or of every kind of object it can be; one is optional if any lacks it. */
function fieldsOf(types: readonly Type[]) {
  const found = new Map<string, { types: Type[]; optional: boolean }>();
  const properties = types.map((type) => type.getProperties());
  for (const symbol of properties.flat()) {
    const field = found.get(symbol.name) ?? { types: [], optional: false };
    field.types.push(checker.getTypeOfSymbol(symbol));
    field.optional ||= (symbol.flags & SymbolFlags.Optional) !== 0;
    found.set(symbol.name, field);
  }
  for (const field of found.values()) field.optional ||= field.types.length < types.length;
  return found;
}

/** Every way in which a schema and the app's own type say something else. */
function differences(root: Schema, schema: Schema, types: readonly Type[], at: string): string[] {
  const {
    type,
    enum: values,
    items,
    properties,
    required,
    additionalProperties,
  } = resolved(root, schema);
  const kind = [type].flat().find((item) => item !== "null");
  const all = types.flatMap(choices);
  const literals = all.filter((item) => item.isStringLiteralType() || item.isNumberLiteralType());
  if (literals.length === all.length && at !== ".schemaVersion") {
    const listed = [...new Set(literals.map(({ value }) => value))].sort();
    return JSON.stringify(listed) === JSON.stringify([...(values ?? [])].sort())
      ? []
      : [`${at}: the type allows ${listed.join(", ")}; the schema ${values?.join(", ")}`];
  }
  if (kind !== "array" && kind !== "object") {
    const expected = new Set(
      [type]
        .flat()
        .flatMap((item) => (item === "integer" ? "number" : item === "null" ? [] : item)),
    );
    const names = new Set(all.map((item) => (item.isLiteralType() ? typeof item.value : checker.typeToString(item)))); // prettier-ignore
    return [...names, ...expected].every((name) => names.has(name!) && expected.has(name!)) &&
      !values
      ? []
      : [`${at}: the type is ${[...names].join(" | ")}; the schema ${[...expected].join(" | ")}`];
  }
  if (kind === "array") {
    const elements = all.map((item) => item.getNumberIndexType());
    if (elements.some((item) => !item) || !items) return [`${at}: only one of them is a list`];
    return differences(root, items, elements as Type[], `${at}[]`);
  }
  if (typeof additionalProperties === "object") {
    const entries = all.map((item) => item.getStringIndexType());
    return entries.some((item) => !item)
      ? [`${at}: only the schema takes any name`]
      : differences(root, additionalProperties, entries as Type[], `${at}.*`);
  }
  const fields = fieldsOf(all);
  return [
    ...Object.keys(properties ?? {})
      .filter((name) => !fields.has(name) && !properties![name]!["x-older"])
      .map((name) => `${at}.${name}: only in the schema`),
    ...[...fields].flatMap(([name, field]) => {
      const here = `${at}.${name}`;
      const own = properties && Object.hasOwn(properties, name) ? properties[name] : undefined;
      if (!own) return [`${here}: only in the type`];
      return [
        ...(own["x-older"] ? [`${here}: the type has it, so it isn't only older`] : []),
        ...(field.optional === !!required?.includes(name)
          ? [`${here}: ${field.optional ? "optional" : "required"} only in the type`]
          : []),
        ...differences(root, own, field.types, here),
      ];
    }),
  ];
}

test("the pack's schema and types have the same fields", () => {
  const schema = readSchema("pack");
  assert.deepEqual(differences(schema, schema, [typeOf("src/shared/pack.ts", "Pack")], ""), []);
});

test("the remarks' schema and types have the same fields", () => {
  const schema = readSchema("remarks");
  assert.deepEqual(
    differences(schema, schema, [typeOf("src/shared/remarks.ts", "Remark")], ""),
    [],
  );
});

test("a field that only one of them has is found", () => {
  const schema = readSchema("pack");
  const pack = typeOf("src/shared/pack.ts", "Pack");
  const scene = schema.definitions!.scene!;
  delete scene.properties!.water;
  scene.properties!.mist = { type: "string" };
  assert.deepEqual(differences(schema, schema, [pack], ""), [
    ".scenes[].mist: only in the schema",
    ".scenes[].water: only in the type",
  ]);
});
