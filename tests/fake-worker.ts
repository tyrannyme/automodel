import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import type { TestContext } from "node:test";
import type { Worker } from "../src/engine/blender-pool.ts";
import { createBlenderPool } from "../src/engine/blender-pool.ts";
import { createEngine, type EngineOptions } from "../src/engine/engine.ts";
import type { Reply } from "../src/engine/protocol.ts";
import { parseGlb, writeGlb } from "../src/shared/glb.ts";

/** What CatKit asks of one Blender job, as far as the stand-in plays along. */
export interface PlannedJob {
  work: string;
  code: string;
  report: string;
  output?: string;
  source?: string;
  modules?: Record<string, string>;
}

const lantern = fs.readFileSync(new URL("../fixtures/lantern.glb", import.meta.url));

/** A lantern on a slab it stands a little way into: parts that cross, which a review shows up close. */
export function crossingParts(): Buffer {
  const { document, binary } = parseGlb(lantern) as {
    document: { [list: string]: any[] };
    binary: Uint8Array;
  };
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1, (i >> 1) & 1, (i >> 2) & 1]);
  const at = corners.flatMap(([x, y, z]) => [x! - 0.5, y! * 0.1 - 0.05, z! - 0.5]);
  const faces = [
    [0, 4, 6, 2],
    [1, 3, 7, 5],
    [0, 1, 5, 4],
    [2, 6, 7, 3],
    [0, 2, 3, 1],
    [4, 5, 7, 6],
  ].flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!]);
  const start = Math.ceil(binary.length / 4) * 4;
  const bytes = Buffer.concat([
    Buffer.concat([binary], start),
    Buffer.from(new Float32Array(at).buffer),
    Buffer.from(new Uint16Array(faces).buffer),
  ]);
  const views = document.bufferViews!.push(
    { buffer: 0, byteOffset: start, byteLength: 96 },
    { buffer: 0, byteOffset: start + 96, byteLength: 72 },
  );
  const accessors = document.accessors!.push(
    {
      bufferView: views - 2,
      componentType: 5126,
      count: 8,
      type: "VEC3",
      min: [-0.5, -0.05, -0.5],
      max: [0.5, 0.05, 0.5],
    },
    { bufferView: views - 1, componentType: 5123, count: 36, type: "SCALAR" },
  );
  const mesh = document.meshes!.push({
    name: "Slab",
    primitives: [{ attributes: { POSITION: accessors - 2 }, indices: accessors - 1 }],
  });
  const node = document.nodes!.push({ name: "Slab", mesh: mesh - 1 });
  document.scenes![0].nodes.push(node - 1);
  document.buffers![0].byteLength = bytes.length;
  return Buffer.from(writeGlb(document, bytes));
}

/** The configuration a Blender job's script ends with. */
export function jobConfig(code: string): PlannedJob {
  const call = /run_catkit_job\(json\.loads\((.*)\)\)\s*$/s.exec(code)![1]!;
  return JSON.parse(JSON.parse(call) as string) as PlannedJob;
}

/** Writes the files a real job leaves: a model and its report. */
function perform(job: PlannedJob, model: Buffer): void {
  fs.writeFileSync(
    job.report,
    JSON.stringify({
      coordinateSystem: "Blender",
      meshCount: 1,
      vertices: 8,
      triangles: 12,
      bounds: { min: [0, 0, 0], max: [1, 1, 1], size: [1, 1, 1] },
      objects: [],
      materials: [],
      warnings: [],
      modules: Object.keys(job.modules ?? {}),
    }),
  );
  if (job.output) fs.writeFileSync(job.output, model);
  if (job.source) fs.writeFileSync(job.source, "BLENDER fake source");
}

export interface FakeBlenders {
  start(signal?: AbortSignal): Promise<Worker>;
  /** How many were ever started, and the jobs each ran, in order. */
  started: number;
  jobs: PlannedJob[];
  /** The GLB that every job exports. */
  model: Buffer;
  /** Runs before each job; a promise holds it up. */
  before?: ((job: PlannedJob) => void | Promise<void>) | undefined;
}

/**
 * Stand-ins for headless Blenders, over the same socket protocol. A job's code says how
 * it goes: `raise` fails it, `hang` never ends it, `crash` takes its Blender down.
 */
export function fakeBlenders(): FakeBlenders {
  const fake: FakeBlenders = {
    started: 0,
    jobs: [],
    model: lantern,
    async start() {
      fake.started += 1;
      const ended = Promise.withResolvers<string>();
      const sockets = new Set<net.Socket>();
      const server = net.createServer((socket) => {
        sockets.add(socket);
        socket.on("error", () => undefined);
        let text = "";
        socket.on("data", (chunk) => {
          text += chunk.toString();
          let command: { type: string; params: { code?: string }; token?: string };
          try {
            command = JSON.parse(text);
          } catch {
            return;
          }
          void (async () => {
            const job = jobConfig(command.params.code!);
            fake.jobs.push(job);
            await fake.before?.(job);
            const reply = (value: object) => socket.end(JSON.stringify(value));
            const says = (word: string) => job.code.includes(word);
            if (says("crash")) return stop("Segmentation fault");
            if (says("hang")) return;
            if (says("raise"))
              return reply({ status: "error", message: "NameError: name 'wood' is not defined" });
            perform(job, fake.model);
            reply({ status: "success", result: { executed: true, result: "" } });
          })();
        });
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      const stop = (reason: string) => {
        if (!worker.alive) return;
        worker.alive = false;
        for (const socket of sockets) socket.destroy();
        server.close();
        ended.resolve(reason);
      };
      const worker: Worker = {
        connection: {
          host: "127.0.0.1",
          port: (server.address() as net.AddressInfo).port,
          token: "secret",
        },
        alive: true,
        ended: ended.promise,
        stop: () => stop("stopped"),
      };
      return worker;
    },
  };
  return fake;
}

/** An engine on an empty library with fake Blenders, closed when the test ends. */
export function testEngine(t: TestContext, options: Partial<EngineOptions> = {}) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "catkit engine "));
  const library = path.join(userData, "packs-data");
  const blenders = fakeBlenders();
  const open = (more: Partial<EngineOptions> = {}) =>
    createEngine({
      library,
      userData,
      blender: (scheduler) => createBlenderPool({ scheduler, start: blenders.start }),
      ...options,
      ...more,
    });
  const engine = open();
  t.after(async () => {
    await engine.close();
    fs.rmSync(userData, { recursive: true, force: true, maxRetries: 10 });
  });
  return { engine, blenders, userData, library, open, ...callers(engine) };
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
