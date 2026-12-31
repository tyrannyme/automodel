/**
 * Runs one model script with Flesh, in a process of its own that `src/engine/lib/flesh-job.ts` starts
 * and ends. Node's permissions let it read Flesh and this file and nothing else; Flesh takes the
 * rest away before the script runs. Places out are in metres with Z up, as Blender's are.
 */
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";

type Point = [number, number, number];
interface Asked {
  folder: string;
  limitMs: number;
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

host.once("message", async ({ folder, limitMs, job }: Asked) => {
  // An engine that was killed can't end a script that never does.
  new Worker(`setTimeout(() => process.kill(${host.pid}, "SIGKILL"), ${limitMs + 5000})`, {
    eval: true,
  }).unref();
  const load = (name: string) =>
    import(pathToFileURL(path.join(folder, "src", "ts", `${name}.ts`)).href);
  const answer = (said: object) => host.send!(said);
  try {
    const flesh = await load("job");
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
