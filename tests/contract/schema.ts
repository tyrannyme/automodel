/** Checks a value against the part of JSON Schema that docs/contract/operations.json uses. */

export type Schema = Record<string, any>;

const typeOf = (value: unknown) =>
  value === null ? "null" : Array.isArray(value) ? "array" : typeof value;

/** What is wrong with the value, each with where; empty when it fits. */
export function misfits(value: any, schema: Schema, all: Schema, at = "result"): string[] {
  if (schema.$ref) return misfits(value, all[schema.$ref.split("/").at(-1)], all, at);
  const type = typeOf(value);
  const types = [schema.type ?? type].flat();
  if (!types.some((item) => item === type || (item === "integer" && Number.isInteger(value))))
    return [`${at} is ${type}, not ${types.join(" or ")}`];
  const wrong: string[] = [];
  const say = (what: string) => void wrong.push(`${at} ${what}`);
  for (const part of schema.allOf ?? []) wrong.push(...misfits(value, part, all, at));
  const options: Schema[] = schema.anyOf ?? schema.oneOf ?? [];
  const tries = options.map((option) => misfits(value, option, all, at));
  if (tries.length && tries.every((found) => found.length))
    wrong.push(...tries.sort((a, b) => a.length - b.length)[0]!);
  if ("const" in schema && value !== schema.const) say(`isn't ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value))
    say(`is ${JSON.stringify(value)}, not one of ${schema.enum.join(", ")}`);
  if (type === "string" && schema.pattern && !new RegExp(schema.pattern).test(value))
    say(`is ${JSON.stringify(value)}, which doesn't match ${schema.pattern}`);
  if (type === "array") {
    if (value.length < (schema.minItems ?? 0) || value.length > (schema.maxItems ?? Infinity))
      say(`has ${value.length} items`);
    for (const [index, item] of value.entries())
      if (schema.items) wrong.push(...misfits(item, schema.items, all, `${at}[${index}]`));
  }
  if (type === "object") {
    for (const name of schema.required ?? []) if (!(name in value)) say(`has no ${name}`);
    for (const [name, item] of Object.entries(value)) {
      const known = schema.properties?.[name] ?? schema.additionalProperties;
      if (known === false) say(`has ${name}, which the contract doesn't`);
      else if (known) wrong.push(...misfits(item, known, all, `${at}.${name}`));
    }
  }
  return wrong;
}

/** What any answer may have beside the operation's own fields. */
const beside = ["remarks", "pictures", "images", "imageWarnings", "warning", "repeat"];

export function resultMisfits(result: any, operation: Schema, all: Schema): string[] {
  const own = Object.entries(result).filter(
    ([name]) => !beside.includes(name) || operation.result.properties?.[name],
  );
  return misfits(Object.fromEntries(own), operation.result, all);
}
