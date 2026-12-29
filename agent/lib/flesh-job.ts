import { fork } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { decodeJpeg, encodePng } from "./image-limits.ts";
import { currentInvocation } from "../../src/engine/context.ts";
import { blenderScript } from "../../src/main/blender.ts";
import { orderTextureSets } from "../../src/main/glb-texture-sets.ts";
import { requireWholeGlb } from "../../src/main/glb-check.ts";
import { CatkitError } from "../../src/shared/errors.ts";
import type { ProjectPalette } from "../../src/shared/project-palette.ts";
import type { BlenderGeometryReport } from "./blender-job.ts";
import { fleshFolder, fleshReport, fleshTurn } from "./flesh.ts";

/** A script that ran past its time limit: it may be right, only slow. */
export class FleshTimeoutError extends CatkitError {
  constructor(limitMs: number) {
    super(
      "script_timeout",
      `The script ran past CatKit's ${Math.round(limitMs / 1000)} s time limit and was ended, so nothing was saved. It may be correct, just too slow, or it never ends.`,
      "Look for a loop that never ends and for shapes with far more points than they need, or allow it more time with timeoutSeconds (up to 600).",
    );
    this.name = "FleshTimeoutError";
  }
}

interface Answer {
  glb?: Uint8Array;
  report?: { notes: string[]; ideas: string[] };
  bounds?: { min: number[]; max: number[] };
  expressions?: NonNullable<BlenderGeometryReport["expressions"]>;
  printed: string;
  modules: string[];
  /** What is wrong with the script, and where. */
  wrong?: string;
}

/** JavaScript may take this much, besides what Flesh holds. */
const heapMb = 4096;

/**
 * Runs a script with Flesh: the counterpart of `runBlenderJob`, with the same reply. A script
 * builds a model, from nothing or from the shapes of `change`. With `model` it reads that saved GLB
 * and only prints.
 */
export async function runFleshJob(options: {
  name: string;
  code: string;
  /** A saved GLB to ask about. */
  model?: Buffer;
  /** A finished GLB without a script of its own, which the code changes: it exports `moving(model, { parts, clips })`. */
  change?: Buffer;
  palette?: ProjectPalette;
  /** The pack's TypeScript modules by name; the report lists the ones the code imported. */
  modules?: Record<string, string>;
  /** The pack's modules in Python, which it can't import. */
  foreign?: string[];
  references?: Record<string, { bytes: Buffer; extension: string }>;
  abortSignal?: AbortSignal | undefined;
}): Promise<{ model: Buffer; report: BlenderGeometryReport }> {
  const folder = fleshFolder();
  const saved = options.model ?? options.change;
  if (saved) requireWholeGlb(saved, "The selected revision's GLB");
  const limitMs = currentInvocation()?.timeoutMs ?? 180_000;
  const job = {
    name: options.name,
    script: options.code,
    // All of them, so that a name that is written wrong can be told from one that isn't there.
    modules: options.modules ?? {},
    ...(options.palette && { palette: coloursOf(options.palette) }),
    references: Object.fromEntries(
      Object.entries(options.references ?? {}).map(([id, image]) => [id, pngOf(id, image)]),
    ),
    ...(options.model && { model: options.model }),
    ...(options.change && { change: options.change }),
  };
  const answer = await fleshTurn(
    () => inProcess(folder, limitMs, job, options.abortSignal),
    options.abortSignal,
  );
  const { glb, printed, wrong } = answer;
  if (wrong) {
    // What a Flesh from before `change` says of the import.
    if (options.change && wrong.includes("Only a question about a saved model"))
      throw new CatkitError(
        "missing",
        "The Flesh in flesh.folder is too old to change a finished file. Nothing was saved.",
        "Have the user install a newer Flesh, or send code with rebuild: true to make the model anew from a whole script.",
      );
    const wanted = /can't import "([^"]+)"/.exec(wrong)?.[1]?.replace(/^\.\/|\.[jt]s$/g, "");
    const python =
      wanted && options.foreign?.includes(wanted)
        ? `\nThe pack's module ${wanted} is Python, for Blender. Write what you need of it as a TypeScript module with another name.`
        : "";
    throw new Error(
      `${wrong}${python}${printed && `\nBefore that it printed:\n${printed.slice(-2000)}`}`,
    );
  }
  const model = options.model ?? (glb && Buffer.from(orderTextureSets(Buffer.from(glb))));
  if (!model) throw new Error("Flesh did not return a GLB.");
  const { notes = [], ideas = [] } = answer.report ?? {};
  return {
    model,
    report: {
      ...fleshReport(model, answer),
      ...(notes.length && { notes }),
      ...(ideas.length && { ideas }),
      ...(printed && { printed }),
      modules: answer.modules,
    },
  };
}

/** `palette.Reed`, with `palette["Reed shadow"]` and `palette["Reed highlight"]` where it has them. */
const coloursOf = ({ colors }: ProjectPalette): Record<string, string> =>
  Object.fromEntries(
    colors.flatMap(({ name, color, shadow, highlight }) => [
      [name, color],
      ...(shadow ? [[`${name} shadow`, shadow]] : []),
      ...(highlight ? [[`${name} highlight`, highlight]] : []),
    ]),
  );

function pngOf(id: string, { bytes, extension }: { bytes: Buffer; extension: string }): Uint8Array {
  if (extension === ".png") return bytes;
  if (extension === ".jpg") {
    const { data, width, height } = decodeJpeg(bytes);
    return encodePng(data, { width, height });
  }
  throw new Error(
    `Reference ${id} is a ${extension.slice(1).toUpperCase()} picture, which a script for Flesh can't read. Add it to the pack as a PNG or JPEG file.`,
  );
}

/**
 * A process and not a thread: Node can shut one in, and ending it frees everything. It gets
 * nothing of this one's environment, where keys may be.
 */
function inProcess(
  folder: string,
  limitMs: number,
  job: object,
  abortSignal?: AbortSignal,
): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const script = fs.realpathSync(blenderScript("flesh_job.ts"));
    const reads = [
      script,
      path.join(path.dirname(path.dirname(script)), "package.json"),
      path.join(folder, "package.json"),
      path.join(folder, "flesh.wasm"),
      path.join(folder, "src", "*"),
    ];
    const child = fork(script, [], {
      cwd: folder,
      env: {
        ...(process.versions.electron && { ELECTRON_RUN_AS_NODE: "1" }),
        ...(process.env.SystemRoot && { SystemRoot: process.env.SystemRoot }),
      },
      execArgv: [
        "--permission",
        // For the thread that ends a script whose engine is gone.
        "--allow-worker",
        ...reads.map((file) => `--allow-fs-read=${file}`),
        `--max-old-space-size=${heapMb}`,
        "--no-warnings",
      ],
      serialization: "advanced",
      stdio: ["ignore", "ignore", "pipe", "ipc"],
    });
    let said = "";
    child.stderr!.on("data", (chunk: Buffer) => (said = (said + chunk.toString()).slice(-4000)));
    const end = (settle: () => void) => {
      clearTimeout(timer);
      abortSignal?.removeEventListener("abort", stop);
      child.kill("SIGKILL");
      settle();
    };
    const stop = () => end(() => reject(abortSignal!.reason));
    const timer = setTimeout(() => end(() => reject(new FleshTimeoutError(limitMs))), limitMs);
    abortSignal?.addEventListener("abort", stop, { once: true });
    child.once("message", (answer) => end(() => resolve(answer as Answer)));
    child.once("error", (error) => end(() => reject(error)));
    child.once("close", (code, signal) =>
      end(() =>
        reject(
          new Error(
            /heap out of memory/.test(said)
              ? `The script ran out of memory at ${heapMb / 1024} GB. Make shapes with fewer points and smaller pictures.`
              : `Flesh ended without an answer (${signal ?? `code ${code}`}). ${said.trim().split("\n").at(-1) ?? ""}`.trim(),
          ),
        ),
      ),
    );
    child.send({ folder, limitMs, job });
  });
}
