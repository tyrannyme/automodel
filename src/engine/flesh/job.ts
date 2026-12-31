/**
 * Runs one model script with Flesh, in a process of its own that `src/engine/lib/flesh-job.ts` starts
 * and ends. Node's permissions let it read Flesh and this file and nothing else; Flesh takes the
 * rest away before the script runs. Places out are in metres with Z up, as the engine reports them.
 */
import { Worker } from "node:worker_threads";
import { fleshFiles } from "./files.ts";

type Point = [number, number, number];
interface Asked {
  /** The process that asks, which may be gone by the time this one reads it. */
  engine: number;
  folder: string;
  limitMs: number;
  /** What the references are called, by ID. */
  names: Record<string, string>;
  job: {
    name: string;
    script: string;
    model?: Uint8Array;
    change?: Uint8Array;
    [key: string]: unknown;
  };
}

// The script won't have it.
const host = process;

host.once("message", async ({ engine, folder, limitMs, names, job }: Asked) => {
  // An engine that was killed can't end a script that never does. Another process is the parent
  // then, or on Windows none.
  new Worker(
    `const end = () => process.kill(${host.pid}, "SIGKILL");
    setTimeout(end, ${limitMs + 5000});
    setInterval(() => {
      try {
        if (process.ppid !== ${engine}) end();
        process.kill(${engine}, 0);
      } catch {
        end();
      }
    }, 1000);`,
    { eval: true },
  ).unref();
  const load = fleshFiles(folder);
  const answer = (said: object) => host.send!(said);
  try {
    const flesh = await load("job");
    nameReferences(flesh.given, names);
    const { read, morphs } = await load("read");
    const done = await flesh.job(job);
    const glb = done.glb ?? job.model;
    const { low, high } = boxOf(read(glb));
    answer({
      ...done,
      bounds: {
        min: [low[0], -high[2], low[1]],
        max: [high[0], -low[2], high[1]],
      },
      expressions: morphs(glb).map(
        (morph: { name: string; meshes: string[]; vertices: number; reach: number }) => ({
          name: morph.name,
          meshes: morph.meshes,
          vertices: morph.vertices,
          reach: Math.round(morph.reach * 1e4) / 1e4,
        }),
      ),
    });
  } catch (error) {
    const { message, printed } = error as Error & { printed?: string };
    answer({ wrong: message, printed: printed ?? "" });
  }
});

/**
 * Has a script find a picture by its reference's name too: "Side view.png" is also "Side view" and
 * side_view. `Object.values(references)` still has each once, in the order they were given.
 */
function nameReferences(given: { pack: object }, names: Record<string, string>) {
  let pack = given.pack;
  Object.defineProperty(given, "pack", {
    get: () => pack,
    set(made: { references: Record<string, unknown> }) {
      const { references } = made;
      for (const [id, name] of Object.entries(names)) {
        const plain = name.replace(/\.(png|jpe?g)$/i, "");
        for (const called of [name, plain, plain.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "_")])
          if (!Object.hasOwn(references, called))
            Object.defineProperty(references, called, { value: references[id] });
      }
      pack = made;
    },
  });
}

type Part = { shape?: { bounds: { low: Point; high: Point } }; parts: Part[] };

function boxOf(parts: Part[]): { low: Point; high: Point } {
  const boxes = (inside: Part[]): { low: Point; high: Point }[] =>
    inside.flatMap(({ shape, parts: deeper }) => [
      ...(shape ? [shape.bounds] : []),
      ...boxes(deeper),
    ]);
  const all = boxes(parts);
  const far = (end: "low" | "high", pick: (...x: number[]) => number) =>
    [0, 1, 2].map((axis) => pick(...all.map((box) => box[end][axis]!))) as Point;
  return { low: far("low", Math.min), high: far("high", Math.max) };
}
