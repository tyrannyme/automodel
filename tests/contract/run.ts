/**
 * Holds a program to docs/contract: `node tests/contract/run.ts --command PATH` runs every case
 * in cases/ on it, each in a folder and a library of its own. README.md says how a case is written.
 * tests/contract-2 runs its cases with it too: a Contract is what the two versions differ in.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { differences, folderDifferences, sniff, zipNames } from "./match.ts";
import { resultMisfits, type Schema } from "./schema.ts";

type Json = Record<string, any>;

interface Case {
  name: string;
  /** What this computer must have, else the case is left out, such as `browser`. */
  needs?: string[];
  env?: Record<string, string>;
  steps: Json[];
}

const root = fileURLToPath(new URL("../..", import.meta.url));
const here = fileURLToPath(new URL(".", import.meta.url));
const readJson = (file: string): any => JSON.parse(fs.readFileSync(file, "utf8"));

type Say = (what: string) => void;

export interface Contract {
  /** The folder that has the cases. */
  folder: string;
  /** The program that is run when none is named. */
  command?: string;
  operations: Schema[];
  definitions: Schema;
  /** Where the library is, in the folder that CATKIT_USER_DATA names. */
  library: string;
  /** The field of an answer that names a job. */
  job: string;
  /** The operation that a command line runs, by its words. */
  operationOf(words: string[]): Schema | undefined;
  /** The operation that a tool runs. */
  toolOf(name: string): Schema | undefined;
  /** What to call a command line in a list. */
  commandOf(words: string[]): string;
  /** Why this computer hasn't what a case needs, by what `doctor` said. */
  lacks(need: string, checks: Json[]): string | undefined;
  /** What else holds for every answer. */
  check?(answer: any, say: Say): void;
  /** The processes that a case started and that still live, or undefined if this system can't tell. */
  left?(place: string): number[] | undefined;
  /** Whether the cases run in the order they are written, instead of the longest first. */
  inOrder?: boolean;
  /** What to say after the run. */
  notes?(): string[];
}

/** The exit code of each error, as docs/contract/command.md lists them; the others' is 1. */
const exitCodes: Record<string, number> = {
  bad_input: 2,
  not_found: 3,
  ambiguous: 3,
  needs_person: 4,
  renderer_unavailable: 5,
  missing: 5,
  damaged: 5,
  engine_unreachable: 5,
  claimed: 6,
  conflict: 6,
  busy: 6,
  checks_failed: 8,
};
export const errorCodes = [
  ...Object.keys(exitCodes),
  "failed",
  "script_timeout",
  "cancelled",
  "interrupted",
];

const longest = 180_000;

/** Finds the operation that a command line runs: the longest command that its words start with. */
export const operationFinder =
  (operations: Schema[]) =>
  (words: string[]): Schema | undefined => {
    const line = `${words.slice(0, 3).join(" ")} `;
    return operations
      .filter(({ cli }) => line.startsWith(`${cli.path} `))
      .sort((a, b) => b.cli.path.length - a.cli.path.length)[0];
  };

function firstContract(): Contract {
  const { operations, definitions } = readJson(path.join(root, "docs/contract/operations.json"));
  const byName = new Map<string, Schema>(
    operations.flatMap((item: Schema) =>
      [item.name, ...(item.aliases ?? [])].map((name) => [name, item]),
    ),
  );
  const byWords = operationFinder(operations);
  const operationOf = (words: string[]) =>
    words[0] === "tool" ? byName.get(words[1]!) : byWords(words);
  return {
    folder: here,
    command: path.join(root, "bin/catkit.mjs"),
    operations,
    definitions,
    library: "packs-data",
    job: "jobId",
    operationOf,
    toolOf: (name) => byName.get(name),
    commandOf: (words) => operationOf(words)?.cli.path ?? words[0]!,
    lacks: (_need, checks) => {
      const browser = checks.find(({ name }) => name === "Browser");
      return browser?.ok ? undefined : `${browser?.detail} ${browser?.next ?? ""}`.trim();
    },
  };
}

/** The words of a command line as an answer writes it, without the program's name. */
function wordsOf(line: string): string[] {
  const words = [...line.matchAll(/(?:"(?:\\.|[^"\\])*"|'[^']*'|[^\s"'])+/g)].map(([word]) =>
    word.replace(/"((?:\\.|[^"\\])*)"|'([^']*)'/g, (_all, double?: string, single?: string) =>
      double === undefined ? single! : double.replace(/\\(.)/g, "$1"),
    ),
  );
  if (words[0] !== "catkit") throw new Error(`This is no command of catkit: ${line}`);
  return words.slice(1);
}

/** A web server with what Poly Haven would say, so that no case needs the network. */
async function polyHaven(): Promise<http.Server> {
  const routes = readJson(path.join(here, "polyhaven.json"));
  const server = http.createServer((request, response) => {
    const { pathname, searchParams } = new URL(request.url!, "http://localhost");
    const type = searchParams.get("type") ?? searchParams.get("t");
    const { port } = server.address() as AddressInfo;
    if (pathname.startsWith("/files/tests/"))
      return void response.end(fs.readFileSync(path.join(root, pathname.slice(7))));
    const about = JSON.stringify(routes[type ? `${pathname}?${type}` : pathname] ?? {});
    // A file is named by its path here; its size and hash are what the download is held to.
    const filled = about.replaceAll(/\{"file":"([^"]+)"(,?)/g, (_all, name: string, more) => {
      const bytes = fs.readFileSync(path.join(root, name));
      const md5 = createHash("md5").update(bytes).digest("hex");
      const url = `http://127.0.0.1:${port}/files/${name}`;
      return `${JSON.stringify({ url, size: bytes.length, md5 }).slice(0, -1)}${more}`;
    });
    response.setHeader("content-type", "application/json");
    response.end(filled.replaceAll("${server}", `http://127.0.0.1:${port}`));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

/** An MCP client of one `catkit mcp`, on its stdin and stdout. */
function mcpClient(child: ChildProcess) {
  const waiting = new Map<unknown, (message: Json | Error) => void>();
  let text = "";
  let last = 0;
  const giveUp = (why: string) => {
    for (const settle of waiting.values()) settle(new Error(why));
    waiting.clear();
  };
  child.stdout!.setEncoding("utf8").on("data", (chunk: string) => {
    text += chunk;
    for (let end = text.indexOf("\n"); end >= 0; end = text.indexOf("\n")) {
      const line = text.slice(0, end);
      text = text.slice(end + 1);
      let message: Json;
      try {
        message = JSON.parse(line);
      } catch {
        return giveUp(`stdout has a line that is no message: ${line.slice(0, 300)}`);
      }
      waiting.get(message.id)?.(message);
      waiting.delete(message.id);
    }
  });
  const notify = (method: string, params?: Json) =>
    void child.stdin!.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`);
  const ask = (method: string, params: Json) =>
    new Promise<Json>((resolve, reject) => {
      const id = (last += 1);
      const late = setTimeout(() => reject(new Error(`${method} got no answer.`)), longest);
      waiting.set(id, (message) => {
        clearTimeout(late);
        if (message instanceof Error) reject(message);
        else resolve(message);
      });
      child.stdin!.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  const ended = new Promise<number | null>((resolve) => child.once("close", resolve));
  void ended.then((code) => giveUp(`The server ended with ${code} before it answered.`));
  return { notify, ask, ended, close: () => (child.stdin!.end(), ended) };
}

export interface Outcome {
  name: string;
  wrong: string[];
  ms: number;
  steps: number;
  /** How many steps went right before the first that didn't, and the command of that one. */
  passed: number;
  stoppedAt?: string;
}

export interface Report {
  outcomes: Outcome[];
  skipped: { name: string; why: string }[];
  /** Operations that no case called with success. */
  unanswered: string[];
  /** Error codes that no case saw. */
  unseen: string[];
}

interface Options {
  /** What the program is held to: version 1, if nothing else is given. */
  contract?: Contract;
  /** The program, instead of this checkout's. */
  command?: string | undefined;
  /** Only cases whose name matches this pattern. */
  only?: string | undefined;
  /** How many run side by side. */
  jobs?: number;
  /** Keep the cases' folders, and say where they are. */
  keep?: boolean;
  /** Print what every step answered, and go on after a step that went wrong. */
  show?: boolean;
  told?(outcome: Outcome): void;
}

export async function runCases({
  contract = firstContract(),
  command = contract.command,
  only = "",
  jobs = Math.max(2, Math.min(6, os.availableParallelism())),
  keep = false,
  show = false,
  told,
}: Options = {}): Promise<Report> {
  if (!command || !fs.existsSync(command)) throw new Error(`There is no program ${command ?? ""}`);
  const program = path.resolve(command);
  const start = /\.[cm]?[jt]s$/.test(program) ? [process.execPath, program] : [program];
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "catkit contract "));
  const web = await polyHaven();
  const { port } = web.address() as AddressInfo;
  const answered = new Set<string>();
  const codes = new Set<string>();

  /** Nothing of this computer's CatKit: its settings, its library and its variables stay out. */
  const environment = (folder: string): NodeJS.ProcessEnv => ({
    ...Object.fromEntries(
      Object.entries(process.env).filter(([name]) => !name.startsWith("CATKIT_")),
    ),
    HOME: folder,
    XDG_CONFIG_HOME: path.join(folder, "config"),
    XDG_DATA_HOME: path.join(folder, "data"),
    XDG_CACHE_HOME: process.env.XDG_CACHE_HOME ?? path.join(os.homedir(), ".cache"),
    CATKIT_USER_DATA: path.join(folder, "user data"),
    CATKIT_POLYHAVEN_API: `http://127.0.0.1:${port}`,
    CATKIT_POLYHAVEN_DIR: path.join(folder, "polyhaven"),
    CATKIT_GRAPHICS: process.env.CATKIT_GRAPHICS ?? "software",
    ...(process.env.CATKIT_BROWSER && { CATKIT_BROWSER: process.env.CATKIT_BROWSER }),
  });

  async function runCase({ name, env = {}, steps }: Case): Promise<Outcome> {
    const started = performance.now();
    const place = fs.mkdtempSync(path.join(temporary, "case "));
    const folder = path.join(place, "work");
    fs.mkdirSync(folder);
    const library = path.join(place, "user data", contract.library);
    fs.mkdirSync(library, { recursive: true });
    const base = environment(place);
    const known: Record<string, string> = {
      folder,
      library,
      userData: path.join(place, "user data"),
      tomorrow: new Date(Date.now() + 86_400_000).toISOString(),
    };
    const fill = <T>(value: T): T => {
      if (typeof value === "string")
        return value.replaceAll(/\$\{(\w+)\}/g, (_all, key: string) => {
          if (known[key] === undefined) throw new Error(`Nothing saved ${key} yet.`);
          return known[key];
        }) as T;
      if (Array.isArray(value)) return value.map(fill) as T;
      if (!value || typeof value !== "object") return value;
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [fill(key), fill(item)]),
      ) as T;
    };
    const wrong: string[] = [];
    const children = new Set<ChildProcess>();
    const clients = new Map<string, ReturnType<typeof mcpClient>>();
    const later = new Map<string, Promise<void>>();
    /** Jobs that nobody has seen the end of. */
    const unfinished = new Set<string>();

    const launch = (args: string[], more: NodeJS.ProcessEnv, cwd = folder) => {
      const child = spawn(start[0]!, [...start.slice(1), ...args], {
        cwd,
        env: { ...base, ...env, ...more },
        stdio: ["pipe", "pipe", "pipe"],
      });
      children.add(child);
      child.once("close", () => children.delete(child));
      child.on("error", () => children.delete(child));
      child.stdin.on("error", () => undefined);
      return child;
    };
    const ended = async (args: string[], more: NodeJS.ProcessEnv, stdin = "", cwd?: string) => {
      const child = launch(args, more, cwd);
      let [out, err] = ["", ""];
      child.stdout.setEncoding("utf8").on("data", (chunk) => (out += chunk));
      child.stderr.setEncoding("utf8").on("data", (chunk) => (err += chunk));
      child.stdin.end(stdin);
      const late = setTimeout(() => child.kill(), longest);
      const code = await new Promise<number | null>((resolve, reject) => {
        child.once("error", reject);
        child.once("close", resolve);
      });
      clearTimeout(late);
      return { code, out, err };
    };

    const write = (files: Json) => {
      for (const [file, content] of Object.entries(files)) {
        const target = path.resolve(folder, file);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        if (content === null) fs.rmSync(target, { recursive: true, force: true });
        else if (typeof content === "string") fs.writeFileSync(target, content);
        else if (content.merge)
          fs.writeFileSync(target, JSON.stringify({ ...readJson(target), ...content.merge }));
        else if (content.set) {
          const whole = readJson(target);
          for (const [at, value] of Object.entries(content.set)) {
            const names = at.split(".");
            names.slice(0, -1).reduce((from, name) => from[name], whole)[names.at(-1)!] = value;
          }
          fs.writeFileSync(target, JSON.stringify(whole));
        } else if (content.times) {
          const item = JSON.stringify(content.json);
          const items = Array.from({ length: content.times }, (_, index) =>
            item.replaceAll("$n", String(index + 1)),
          );
          fs.writeFileSync(target, `[${items.join(",")}]`);
        } else if (content.copy)
          fs.cpSync(path.join(root, content.copy), target, { recursive: true });
        else fs.writeFileSync(target, JSON.stringify(content.json));
      }
    };
    const checkFile = (file: string, wanted: any, say: Say) => {
      const target = path.resolve(folder, file);
      const exists = fs.existsSync(target);
      if (wanted === null || !exists) {
        if (exists !== (wanted !== null)) say(`${file} is ${exists ? "there" : "missing"}`);
        return;
      }
      if (wanted.like)
        return folderDifferences(target, path.join(root, wanted.like), file).forEach(say);
      if (wanted.names)
        return differences(fs.readdirSync(target).sort(), wanted.names, folder, file).forEach(say);
      const bytes = fs.readFileSync(target);
      const { holds, json, text, ...is } = wanted;
      const found = { ...sniff(bytes), bytes: bytes.length };
      differences(found, is, folder, file).forEach(say);
      if (text) differences(bytes.toString("utf8"), text, folder, file).forEach(say);
      if (json) differences(JSON.parse(bytes.toString("utf8")), json, folder, file).forEach(say);
      if (holds) differences(zipNames(bytes), { $has: holds }, folder, file).forEach(say);
    };
    const save = (answer: any, wanted: Record<string, string> = {}) => {
      for (const [key, at] of Object.entries(wanted)) {
        const value = at.split(".").reduce((from, step) => from?.[step], answer);
        if (value === undefined) throw new Error(`There is no ${at} to save as ${key}.`);
        // A path goes on into JSON, where a backslash would start an escape.
        known[key] = String(value).replaceAll("\\", "/");
      }
    };

    /** What the contract says of every answer, and then what this step says of it. */
    const judge = (step: Json, answer: any, operation: Schema | undefined, say: Say) => {
      if (show) console.log(JSON.stringify(answer));
      const { error } = answer ?? {};
      const failed = error && typeof error === "object";
      if (failed) {
        codes.add(error.code);
        if (!errorCodes.includes(error.code)) say(`the error code ${error.code} isn't one`);
        if (typeof error.message !== "string" || !error.message) say("the error has no message");
        const extra = Object.keys(answer).filter(
          (key) => !["error", contract.job, "repeat"].includes(key),
        );
        if (extra.length) say(`beside the error there is ${extra.join(", ")}`);
      }
      if (failed ? error.code !== step.error : step.error)
        say(
          `it ${failed ? `failed with ${error.code}: ${error.message}` : "worked"}, and ${step.error ?? "no error"} was expected`,
        );
      if (step.next) differences(error?.next, step.next, folder, "next").forEach(say);
      if (step.says) differences(error?.message, step.says, folder, "message").forEach(say);
      if (step.details) differences(error?.details, step.details, folder, "details").forEach(say);
      const job = answer?.[contract.job];
      const running = job && ["queued", "running"].includes(answer.state);
      if (running) unfinished.add(job);
      else {
        const asked = JSON.stringify(step);
        for (const id of unfinished) if (asked.includes(id)) unfinished.delete(id);
      }
      contract.check?.(answer, say);
      if (operation && !failed && !running && step.misses !== true) {
        answered.add(operation.name);
        if (operation.result !== "job")
          resultMisfits(answer, operation, contract.definitions).forEach(say);
      }
      if (step.out !== undefined) differences(answer, step.out, folder).forEach(say);
      const pictures: string[] = !failed && Array.isArray(answer?.images) ? answer.images : [];
      const found = pictures.map((file) => sniff(fs.readFileSync(file)));
      for (const [index, file] of pictures.entries())
        if (!path.isAbsolute(file) || !["png", "jpeg", "webp"].includes(found[index]!.type))
          say(`${file} is no picture`);
      if (step.pictures !== undefined) {
        const wanted =
          typeof step.pictures === "number" ? { $count: step.pictures } : step.pictures;
        differences(found, wanted, folder, "pictures").forEach(say);
      }
      for (const [file, content] of Object.entries(step.files ?? {})) checkFile(file, content, say);
      save(answer, step.save);
    };

    /** Waits until the case has no process left, and names those that stay. */
    const left = async (seconds: number): Promise<number[]> => {
      const end = performance.now() + seconds * 1000;
      for (;;) {
        const found = contract.left?.(place) ?? [];
        if (!found.length || performance.now() > end) return found;
        await sleep(200);
      }
    };

    const runStep = async (step: Json, say: Say): Promise<void> => {
      const { mcp, together } = step;
      const run: string[] | undefined = typeof step.run === "string" ? wordsOf(step.run) : step.run;
      if (step.write) write(step.write);
      if (together)
        return void (await Promise.all(
          together.map((item: Json, index: number) =>
            runStep(item, (what) => say(`${index + 1}: ${what}`)),
          ),
        ));
      if (step.finish) return later.get(step.finish);
      if (step.gone) {
        const found = await left(step.gone);
        if (found.length) return say(`after ${step.gone} s process ${found.join(", ")} still runs`);
        unfinished.clear();
      }
      if (step.kill) {
        const pid = Number(step.kill);
        if (!contract.left?.(place)?.includes(pid))
          return say(`${step.kill} is no process of this case`);
        process.kill(pid, "SIGKILL");
        unfinished.clear();
      }
      if (run) {
        const { code, out, err } = await ended(
          run,
          step.env ?? {},
          step.stdin,
          step.cwd && path.resolve(folder, step.cwd),
        );
        const told = `(exit ${code}, ${err.trim().slice(0, 500) || "nothing on stderr"})`;
        if (step.err !== undefined) differences(err, step.err, folder, "stderr").forEach(say);
        if (step.text !== undefined) {
          differences(out, step.text, folder, "stdout").forEach(say);
          if (code !== (step.exit ?? 0)) say(`it ended with ${code} ${told}`);
          for (const [file, item] of Object.entries(step.files ?? {})) checkFile(file, item, say);
          return;
        }
        let answer: any;
        try {
          answer = JSON.parse(out);
        } catch {
          return say(`stdout is no JSON value: ${out.slice(0, 300)} ${told}`);
        }
        if (out.trimEnd().includes("\n") || !out.endsWith("\n"))
          say("the JSON isn't one line with a line end");
        const wanted = [step.exit ?? (step.error ? (exitCodes[step.error] ?? 1) : 0)].flat();
        if (!wanted.includes(code))
          say(`it ended with ${code}, not ${wanted.join(" or ")} ${told}`);
        judge(step, answer, contract.operationOf(run), say);
        if (answer?.stopped) unfinished.clear();
        return;
      }
      if (!mcp) return;
      let client = clients.get(mcp);
      if (!client) {
        client = mcpClient(launch(["mcp", ...(step.args ?? [])], step.env ?? {}));
        clients.set(mcp, client);
        const { result } = await client.ask("initialize", {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: step.client ?? "tester", version: "1.0.0" },
        });
        client.notify("notifications/initialized");
        if (step.initialize) differences(result, step.initialize, folder).forEach(say);
      }
      if (step.close) {
        const code = await client.close();
        if (code !== 0) say(`it ended with ${code}`);
        return;
      }
      if (step.method) {
        const answer = await client.ask(step.method, step.params ?? {});
        differences(answer, step.out, folder).forEach(say);
        return save(answer, step.save);
      }
      if (!step.call) return;
      const direct = !step.found;
      const { result, error } = await client.ask("tools/call", {
        name: direct ? step.call : "call_tool",
        arguments: direct ? (step.input ?? {}) : { name: step.call, input: step.input ?? {} },
      });
      if (!result) return say(`it is a protocol error: ${JSON.stringify(error)}`);
      const [first, ...others] = result.content;
      const isError = result.isError === true;
      if (isError !== Boolean(step.error))
        say(`isError is ${isError}: ${first?.text.slice(0, 500)}`);
      if (step.text) return void differences(first?.text, step.text, folder).forEach(say);
      const answer = JSON.parse(first.text);
      if (!isError && Array.isArray(answer.images) && !answer.warning) {
        const same =
          others.length === answer.images.length &&
          others.every(
            ({ type, data }: Json, index: number) =>
              type === "image" &&
              Buffer.from(data, "base64").equals(fs.readFileSync(answer.images[index])),
          );
        if (!same) say("the pictures aren't the files in images");
      }
      judge(step, answer, contract.toolOf(step.call), say);
    };

    let passed: number | undefined;
    for (const [index, raw] of steps.entries()) {
      const about =
        (raw.run && [raw.run].flat().join(" ")) ?? raw.call ?? raw.method ?? Object.keys(raw)[0];
      const say = (what: string) => void wrong.push(`step ${index + 1}, ${about}: ${what}`);
      try {
        const step = fill(raw);
        const work = runStep(step, say);
        if (step.start) {
          later.set(step.start, work);
          work.catch(() => undefined);
        } else await work;
      } catch (error) {
        say(error instanceof Error ? error.message : String(error));
      }
      if (wrong.length) passed ??= index;
      // Later steps stand on this one.
      if (wrong.length && !show) break;
    }
    await Promise.allSettled(later.values());
    for (const client of clients.values()) await client.close();
    if (contract.left && !wrong.length && !unfinished.size) {
      const found = await left(5);
      if (found.length)
        wrong.push(`at the end: process ${found.join(", ")} still runs 5 s after the last caller`);
    }
    if (!contract.left || contract.left(place)?.length !== 0)
      await ended(["stop", "--force"], {}).catch(() => undefined);
    for (const child of children) child.kill();
    for (const pid of contract.left?.(place) ?? [])
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // It ended by itself in the meantime.
      }
    const at = passed === undefined ? undefined : steps[passed]!;
    const first = at?.together?.[0] ?? at;
    return {
      name,
      wrong,
      ms: Math.round(performance.now() - started),
      steps: steps.length,
      passed: passed ?? steps.length,
      ...(first && {
        stoppedAt: first.run
          ? typeof first.run === "string"
            ? first.run
            : contract.commandOf(first.run)
          : (first.call ?? first.method ?? Object.keys(first)[0]),
      }),
    };
  }

  const wanted = new RegExp(only);
  const all = fs
    .readdirSync(path.join(contract.folder, "cases"))
    .filter((file) => file.endsWith(".json"))
    .sort()
    .flatMap((file) =>
      (readJson(path.join(contract.folder, "cases", file)) as Case[]).map((item) => ({
        ...item,
        name: `${path.parse(file).name}: ${item.name}`,
      })),
    )
    .filter(({ name }) => wanted.test(name));
  const skipped: Report["skipped"] = [];
  const outcomes: Outcome[] = [];
  try {
    let checks: Json[] = [];
    if (all.some(({ needs }) => needs)) {
      const place = fs.mkdtempSync(path.join(temporary, "doctor "));
      const child = spawn(start[0]!, [...start.slice(1), "doctor", "--json"], {
        cwd: place,
        env: environment(place),
        stdio: ["ignore", "pipe", "ignore"],
      });
      let out = "";
      child.stdout.setEncoding("utf8").on("data", (chunk) => (out += chunk));
      await new Promise((resolve, reject) => child.once("close", resolve).once("error", reject));
      try {
        checks = JSON.parse(out).checks ?? [];
      } catch {
        // A program without `doctor` yet: the cases that need something are left out.
      }
    }
    const queue = all.filter(({ name, needs }) => {
      const why = needs?.map((need) => contract.lacks(need, checks)).find(Boolean);
      if (why) skipped.push({ name, why });
      return !why;
    });
    // The longest first, so that none of them is left to run alone at the end.
    if (!contract.inOrder)
      queue.sort((a, b) => Number(Boolean(b.needs)) - Number(Boolean(a.needs)));
    const next = queue.values();
    await Promise.all(
      Array.from({ length: jobs }, async () => {
        for (const item of next) {
          const outcome = await runCase(item);
          outcomes.push(outcome);
          told?.(outcome);
        }
      }),
    );
  } finally {
    web.close();
    if (keep) console.log(`The cases' folders are in ${temporary}`);
    else fs.rmSync(temporary, { recursive: true, force: true, maxRetries: 10 });
  }
  return {
    outcomes,
    skipped,
    unanswered: contract.operations.map(({ name }) => name).filter((name) => !answered.has(name)),
    unseen: errorCodes.filter((code) => !codes.has(code)),
  };
}

/** Runs the cases with the words of the command line, and prints how each went. */
export async function runFromShell(contract: Contract = firstContract()): Promise<void> {
  const words = process.argv.slice(2);
  const after = (flag: string) =>
    words.includes(flag) ? words[words.indexOf(flag) + 1] : undefined;
  const command = after("--command") ?? contract.command;
  if (!command) {
    console.error("Name the program to run: --command PROGRAM");
    process.exitCode = 2;
    return;
  }
  const started = performance.now();
  const summary = words.includes("--summary");
  const { outcomes, skipped, unanswered, unseen } = await runCases({
    contract,
    command,
    only: after("--only"),
    ...(after("--jobs") && { jobs: Number(after("--jobs")) }),
    keep: words.includes("--keep"),
    show: words.includes("--show"),
    told: ({ name, wrong, ms }) => {
      if (!summary)
        console.log(
          `${wrong.length ? "✗" : "✓"} ${name} (${ms} ms)${wrong.map((w) => `\n    ${w}`).join("")}`,
        );
    },
  });
  if (summary) {
    const stops = new Map<string, number>();
    for (const { name, wrong, passed, steps, stoppedAt } of outcomes.sort((a, b) =>
      a.name.localeCompare(b.name, "en", { numeric: true }),
    )) {
      const where = stoppedAt ?? (wrong.length ? "a process that stays" : undefined);
      console.log(`${name}: ${passed} of ${steps}${where ? `, then ${where}` : ""}`);
      if (where) stops.set(where, (stops.get(where) ?? 0) + 1);
    }
    for (const [where, count] of [...stops].sort((a, b) => b[1] - a[1]))
      console.log(`${count} stopped at ${where}`);
  }
  for (const { name, why } of skipped) console.log(`- ${name}: left out. ${why}`);
  const failed = outcomes.filter(({ wrong }) => wrong.length).length;
  if (!after("--only") && !summary) {
    if (unanswered.length) console.log(`No good call of ${unanswered.join(", ")}.`);
    if (unseen.length) console.log(`No case saw the errors ${unseen.join(", ")}.`);
  }
  for (const note of contract.notes?.() ?? []) console.log(note);
  console.log(
    `${outcomes.length - failed} of ${outcomes.length} cases passed in ${((performance.now() - started) / 1000).toFixed(1)} s.`,
  );
  process.exitCode = failed ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await runFromShell();
