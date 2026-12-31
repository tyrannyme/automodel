import { z } from "zod";

/**
 * A schema for what is saved, made from the strict one for what is given. A misspelt field in an
 * agent's input is refused, but one in a saved scene may be a newer CatKit's: it is left as it
 * is, and everything else is checked. The value comes out as it went in.
 */
export const stored = <T extends z.ZodType>(schema: T) =>
  z.unknown().superRefine((value, context) => {
    const { error } = withoutUnknown(schema, value);
    for (const { path, message } of error?.issues ?? [])
      context.addIssue({ code: "custom", path: [...path], message });
  }) as unknown as z.ZodType<z.output<T>>;

/** Parses the value without the fields that the schema doesn't know. */
export function withoutUnknown<T extends z.ZodType>(
  schema: T,
  value: unknown,
): z.ZodSafeParseResult<z.output<T>> {
  let known = value;
  for (;;) {
    const result = schema.safeParse(known);
    const unknown = (result.error?.issues ?? []).filter(
      (issue) => issue.code === "unrecognized_keys",
    );
    if (!unknown.length) return result;
    // Zod checks what fields must hold together only once it knows them all, so go round again.
    if (known === value) known = structuredClone(value);
    for (const { path, keys } of unknown) {
      const holder = path.reduce<unknown>(
        (at, key) => (at as Record<PropertyKey, unknown>)[key],
        known,
      ) as Record<string, unknown>;
      for (const key of keys) delete holder[key];
    }
  }
}
