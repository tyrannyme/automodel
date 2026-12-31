import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { createEngine, type EngineOptions } from "../src/engine/engine.ts";
import type { Reply } from "../src/engine/protocol.ts";

/** An engine on an empty library, closed when the test ends. Its models are built by Flesh itself. */
export function testEngine(t: TestContext, options: Partial<EngineOptions> = {}) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "catkit engine "));
  const library = path.join(userData, "packs-data");
  const open = (more: Partial<EngineOptions> = {}) =>
    createEngine({ library, userData, ...options, ...more });
  const engine = open();
  t.after(async () => {
    await engine.close();
    fs.rmSync(userData, { recursive: true, force: true, maxRetries: 10 });
  });
  return { engine, userData, library, open, ...callers(engine) };
}

/** Has CatKit use a copy of Flesh in which these modules are others, until the test ends. */
export function changedFlesh(t: TestContext, modules: Record<string, string>): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "catkit flesh "));
  fs.cpSync(fileURLToPath(new URL("../node_modules/flesh/", import.meta.url)), folder, {
    recursive: true,
    dereference: true,
  });
  const sources = path.join(folder, "src", "ts");
  for (const [name, text] of Object.entries(modules)) {
    fs.renameSync(path.join(sources, `${name}.ts`), path.join(sources, `real-${name}.ts`));
    fs.writeFileSync(path.join(sources, `${name}.ts`), text);
  }
  const before = process.env.CATKIT_FLESH;
  process.env.CATKIT_FLESH = folder;
  t.after(() => {
    if (before === undefined) delete process.env.CATKIT_FLESH;
    else process.env.CATKIT_FLESH = before;
    fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10 });
  });
  return sources;
}

/** Makes scripts with this text in them wait, until the function it returns is called. */
export function holdScripts(t: TestContext, text = ""): () => void {
  const sources = changedFlesh(t, {
    job: `import fs from "node:fs";
import { job as run } from "./real-job.ts";
export { given } from "./real-job.ts";
const gate = new URL("./gate", import.meta.url);
export async function job(asked) {
  while (fs.existsSync(gate) && asked.script.includes(${JSON.stringify(text)}))
    await new Promise((resolve) => setTimeout(resolve, 10));
  return run(asked);
}
`,
  });
  const gate = path.join(sources, "gate");
  fs.writeFileSync(gate, "");
  return () => fs.rmSync(gate, { force: true });
}

/** Waits until `read` gives something. */
export async function until<T>(read: () => T | Promise<T>): Promise<NonNullable<T>> {
  for (const deadline = Date.now() + 20_000; Date.now() < deadline; await delay(10)) {
    const value = await read();
    if (value) return value;
  }
  throw new Error("It never happened.");
}

export function callers(engine: { call: ReturnType<typeof createEngine>["call"] }) {
  const call = (name: string, input: object = {}, owner = "ada") =>
    engine.call(name, { input: { ...input }, owner, cwd: os.tmpdir() });
  return {
    call,
    /** The result's data; a failure fails the test with its message. */
    async ok(name: string, input: object = {}, owner?: string) {
      const reply = await call(name, input, owner);
      if (!reply.ok) throw new Error(`${name}: ${reply.error.code}: ${reply.error.message}`);
      if ("running" in reply) throw new Error(`${name} still runs as ${reply.running.jobId}`);
      return reply.result.data as Record<string, any>;
    },
    async fails(name: string, input: object = {}, owner?: string) {
      const reply = await call(name, input, owner);
      if (reply.ok) throw new Error(`${name} worked: ${JSON.stringify(reply)}`);
      return reply.error;
    },
    running(reply: Reply) {
      if (!reply.ok || !("running" in reply)) throw new Error(JSON.stringify(reply));
      return reply.running;
    },
  };
}
