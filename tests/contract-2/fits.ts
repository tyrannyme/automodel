/** Holds a step of a case to docs/contract-2/operations.json: its words, flags, input and answer. */
import type { Schema } from "../contract/schema.ts";
import { commandIn, operationCommands } from "./commands.ts";

type Json = Record<string, any>;

/** What any answer may have beside the operation's own fields, and what says where a job stands. */
const beside = ["remarks", "pictures", "images", "imageWarnings", "warning", "repeat"];
const standing = ["job", "state", "elapsed", "progress", "ahead", "next"];
/** Fields of the call itself, and flags that every command takes. */
const always = ["requestId", "waitSeconds", "timeoutSeconds"];
const switches = ["json", "text", "no-wait", "standalone"];
const flags = ["pack", "as", "library", "input", "images", "wait", ...switches];

export const isJson = (text: string) => /^[[{]/.test(text);

/** The type of what a pattern in an expected answer stands for, or nothing for a plain text. */
function typeOfPattern(text: string): string | undefined {
  if (text === "<any>" || text === "<none>") return "any";
  if (text === "<number>") return "number";
  return /^(<\w+>|re:|path:)|\$\{\w+\}/.test(text) ? "string" : undefined;
}

export function stepChecker({ operations, definitions = {} }: Schema) {
  const plain = (schema: Schema | undefined): Schema | undefined =>
    schema?.$ref ? plain(definitions[schema.$ref.split("/").at(-1)]) : schema;

  /** Whether a schema without alternatives can have this text, number, truth or `null`. */
  const takes = (value: unknown, schema: Schema): boolean => {
    const pattern = typeof value === "string" ? typeOfPattern(value) : undefined;
    if (pattern === "any") return true;
    const type = pattern ?? typeof value;
    const types = [schema.type ?? type].flat().map((item) => item.replace("integer", "number"));
    if (!types.includes(type)) return false;
    if (pattern) return true;
    return "const" in schema ? schema.const === value : !schema.enum || schema.enum.includes(value);
  };

  /** Where a value has a field that the schema doesn't, or something of another kind. */
  const misfits = (value: any, given: Schema | undefined, at: string): string[] => {
    const schema = plain(given);
    // `null` takes a setting away: `limits` says where, and the schema doesn't.
    if (!schema || value === null) return [];
    const options: Schema[] = schema.anyOf ?? schema.oneOf ?? [];
    if (options.length)
      return options
        .map((option) => misfits(value, option, at))
        .sort((a, b) => a.length - b.length)[0]!;
    if (schema.allOf) {
      const parts = (schema.allOf as Schema[]).map((part) => misfits(value, part, at));
      return parts[0]!.filter((where) => parts.every((part) => part.includes(where)));
    }
    if (typeof value !== "object")
      return takes(value, schema) ? [] : [`${at} can't be ${JSON.stringify(value)}`];
    if ("$about" in value) return takes(value.$about, schema) ? [] : [`${at} is no number`];
    const items: any[] | undefined = Array.isArray(value) ? value : value.$has;
    if (items || "$count" in value) {
      if (schema.type && schema.type !== "array") return [`${at} is no list`];
      return (items ?? []).flatMap((item) => misfits(item, schema.items, `${at}[]`));
    }
    if (schema.type && schema.type !== "object") return [`${at} is no object`];
    if (!schema.properties && !schema.additionalProperties) return [];
    return Object.entries(value).flatMap(([name, item]) => {
      const field = schema.properties?.[name] ?? schema.additionalProperties;
      return field ? misfits(item, field, `${at}.${name}`) : [`there is no ${at}.${name}`];
    });
  };

  /** An input as a whole, without the fields of the call. */
  const inputMisfits = (input: Json, { input: schema }: Schema): string[] =>
    misfits(
      Object.fromEntries(Object.entries(input).filter(([name]) => !always.includes(name))),
      schema,
      "input",
    );

  const kebab = (name: string) => name.replaceAll(/[A-Z]/g, (it) => `-${it.toLowerCase()}`);
  const singular = (name: string) => name.replace(/ies$/, "y").replace(/s$/, "");

  /** A flag's JSON with the words that `limits` lets count for others, `also`, in their usual form. */
  const usual = (flag: string, given: any, { limits = {} }: Schema): any => {
    const value = structuredClone(given);
    for (const [path, { also }] of Object.entries<Schema>(limits)) {
      const [first, ...inner] = path.split(".");
      const last = inner.pop();
      if (!also || first !== flag || !last) continue;
      const holder = inner.reduce((from, name) => from?.[name], value);
      const word = holder?.[last]?.toLowerCase();
      if (word) holder[last] = also[word] ?? word;
    }
    return value;
  };

  /** What a command line gives each field, and what is wrong with it. */
  const lineMisfits = (run: string[], operation: Schema, packIsSet: boolean): string[] => {
    const own: Record<string, Schema> = operation.input.properties ?? {};
    const list: string | undefined = operation.cli.items;
    const ofItem: Record<string, Schema> = plain(plain(own[list ?? ""])?.items)?.properties ?? {};
    const fields = { ...ofItem, ...own };
    const names = Object.keys(fields);
    const fieldOf = (flag: string) =>
      names.find((name) => kebab(name) === flag) ??
      names.find(
        (name) => singular(kebab(name)) === flag && plain(fields[name])?.type === "array",
      ) ??
      names.find((name) => `no-${kebab(name)}` === flag);
    const isList = (name: string) => plain(fields[name])?.type === "array";

    const wrong: string[] = [];
    const given = new Map<string, string[]>();
    const words: string[] = [];
    let open: string | undefined;
    let flipped: string | undefined;
    let onlyWords = false;
    for (const word of run.slice(operation.cli.path.split(" ").length)) {
      if (!onlyWords && word === "--") onlyWords = true;
      else if (!onlyWords && word.startsWith("--")) {
        const [flag, value] = word.slice(2).split(/=(.*)/s);
        const field = fieldOf(flag!);
        if (!field && !flags.includes(flag!) && !always.map(kebab).includes(flag!))
          wrong.push(`there is no --${flag}`);
        const name = field ?? flag!;
        given.set(name, [...(given.get(name) ?? []), ...(value === undefined ? [] : [value])]);
        const isSwitch = field
          ? plain(fields[field])?.type === "boolean" || (flag === "world" && value === undefined)
          : switches.includes(name);
        open = value !== undefined || isSwitch ? undefined : name;
        flipped = value === undefined && isSwitch ? name : undefined;
        continue;
      } else if (flipped && !onlyWords && /^(true|false)$/.test(word)) {
        given.get(flipped)!.push(word);
      } else if (open && !onlyWords) {
        given.get(open)!.push(word);
        if (!isList(open)) open = undefined;
      } else words.push(word);
      flipped = undefined;
    }

    const whole = given.get("input")?.[0];
    const input: Json = whole && isJson(whole) ? JSON.parse(whole) : {};
    wrong.push(...inputMisfits(input, operation));
    const free = (operation.cli.positional as string[]).filter((name) => !given.has(name));
    while (words.length && free.length) {
      const name = free.shift()!;
      given.set(name, words.splice(0, !free.length && isList(name) ? words.length : 1));
    }
    if (words.length) wrong.push(`${words.join(" ")} is a word too many`);

    for (const [name, values] of given) {
      const schema = plain(fields[name]);
      for (const text of schema ? values : []) {
        if (/^@|\$\{/.test(text)) continue;
        if (isJson(text) && schema!.type !== "string") {
          const value = usual(name, JSON.parse(text), operation);
          // A list's flag takes the whole list, or one more item for it.
          const single = schema!.type === "array" && !Array.isArray(value);
          wrong.push(...misfits(value, single ? schema!.items : schema, `--${kebab(name)}`));
        } else {
          const wanted = schema!.type === "array" ? plain(schema!.items)! : schema!;
          const options = [text, Number(text), text === "true", null];
          const fits = options.some(
            (value) =>
              (value === null ? text === "null" : !Number.isNaN(value)) &&
              !misfits(value, wanted, "").length,
          );
          if (!fits) wrong.push(`--${kebab(name)} can't be ${text}`);
        }
      }
    }
    // What a file or stdin holds isn't known here.
    if (whole && !isJson(whole)) return wrong;
    const filled = new Set([...given.keys(), ...Object.keys(input)]);
    if (packIsSet) filled.add("pack");
    if (list && !filled.has(list) && Object.keys(ofItem).some((name) => filled.has(name))) {
      filled.add(list);
      for (const name of plain(plain(own[list])!.items)!.required ?? [])
        if (!filled.has(name)) wrong.push(`it needs ${name}`);
    }
    for (const name of operation.input.required ?? [])
      if (!filled.has(name)) wrong.push(`it needs ${name}`);
    return wrong;
  };

  /** The answer that a path such as `items.0.id` needs. */
  const answerWith = ([name, ...rest]: string[]): any => {
    if (name === undefined) return "<any>";
    return /^\d+$/.test(name) ? [answerWith(rest)] : { [name]: answerWith(rest) };
  };

  /** What is wrong with a step, by the environment that it runs in. */
  return (step: Json, env: Record<string, string> = {}): string[] => {
    const { run, call, input = {}, out, save = {}, error, exit } = step;
    const command = Array.isArray(run) ? commandIn(run) : undefined;
    const operation = (operations as Schema[]).find(({ cli, name }) =>
      command ? cli.path === command : name === call,
    );
    if (!operation)
      return command && operationCommands.includes(command) ? ["operations.json hasn't it"] : [];
    const wrong: string[] = [];
    if (error !== "bad_input" && step.text === undefined)
      wrong.push(
        ...(command
          ? lineMisfits(run, operation, Boolean(env.AUTOMODEL_PACK))
          : inputMisfits(input, operation)),
      );
    if (error || operation.result === "job") return wrong;
    const answers = [
      out,
      ...Object.values(save as Record<string, string>).map((at) => answerWith(at.split("."))),
    ].filter((answer) => answer && typeof answer === "object");
    const running = exit === 7 || answers.some((answer) => answer.job);
    const others = [...beside, ...(running ? standing : [])];
    for (const answer of answers) {
      const its = Object.entries(answer).filter(
        ([name]) => !others.includes(name) || plain(operation.result)?.properties?.[name],
      );
      wrong.push(...misfits(Object.fromEntries(its), operation.result, "answer"));
    }
    return wrong;
  };
}
