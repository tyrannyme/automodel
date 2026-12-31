import { AjvJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/ajv";
import fs from "node:fs";

/** The parts of JSON Schema that the saved formats' schemas use. */
export interface Schema {
  $ref?: string;
  type?: string | string[];
  enum?: string[];
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: boolean | Schema;
  items?: Schema;
  /** Only older data has it, so the app's types don't. */
  "x-older"?: true;
  definitions?: Record<string, Schema>;
}

export const readSchema = (name: "pack" | "remarks"): Schema =>
  JSON.parse(
    fs.readFileSync(new URL(`../docs/format/${name}.schema.json`, import.meta.url), "utf8"),
  ) as Schema;

export function validator(schema: Schema): (value: unknown) => string | undefined {
  const check = new AjvJsonSchemaValidator().getValidator(schema as never);
  return (value) => {
    const result = check(value);
    return result.valid ? undefined : result.errorMessage;
  };
}

export const resolved = (root: Schema, schema: Schema): Schema =>
  schema.$ref ? root.definitions![schema.$ref.slice("#/definitions/".length)]! : schema;

/** Every field a schema names, each under the definition that names it, such as `scene.name`. */
export function schemaFields(root: Schema): Set<string> {
  const found = new Set<string>();
  const walk = (schema: Schema, name: string) => {
    if (schema.$ref) return;
    for (const [key, value] of Object.entries(schema.properties ?? {})) {
      found.add(`${name}.${key}`);
      walk(value, `${name}.${key}`);
    }
    if (schema.items) walk(schema.items, `${name}[]`);
    if (typeof schema.additionalProperties === "object")
      walk(schema.additionalProperties, `${name}.*`);
  };
  walk(root, "");
  for (const [name, schema] of Object.entries(root.definitions ?? {})) walk(schema, name);
  return found;
}

/** Which of `schemaFields` a value has, and the paths of the fields that its schema doesn't name. */
export function fieldsOf(root: Schema, value: unknown, seen = new Set<string>()) {
  const unknown = new Set<string>();
  const walk = (item: unknown, schema: Schema, name: string) => {
    if (schema.$ref)
      return walk(item, resolved(root, schema), schema.$ref.slice("#/definitions/".length));
    if (Array.isArray(item)) {
      for (const entry of item) if (schema.items) walk(entry, schema.items, `${name}[]`);
    } else if (item && typeof item === "object")
      for (const [key, entry] of Object.entries(item)) {
        const known = Object.hasOwn(schema.properties ?? {}, key) && schema.properties![key];
        if (known) {
          seen.add(`${name}.${key}`);
          walk(entry, known, `${name}.${key}`);
        } else if (typeof schema.additionalProperties === "object")
          walk(entry, schema.additionalProperties, `${name}.*`);
        else unknown.add(`${name}.${key}`);
      }
  };
  walk(value, root, "");
  return { seen, unknown };
}
