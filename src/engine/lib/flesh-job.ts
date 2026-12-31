import { fork } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { decodeJpeg, encodePng } from "./image-limits.ts";
import { currentInvocation } from "../context.ts";
import { fleshHome, fleshProgram } from "../flesh/home.ts";
import { orderTextureSets } from "../../main/glb-texture-sets.ts";
import { requireWholeGlb } from "../../main/glb-check.ts";
import { CatkitError } from "../../shared/errors.ts";
import { isPythonFile } from "../../shared/script-language.ts";
import type { ProjectPalette } from "../../shared/project-palette.ts";
import type { GeometryReport } from "./geometry-report.ts";
import { fleshReport, fleshTurn } from "./flesh.ts";
import type { ScriptImage } from "./pack-references.ts";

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
  /** The grids of a model built from voxels, as a MagicaVoxel file. */
  vox?: Uint8Array;
  report?: { notes: string[]; ideas: string[] };
  bounds?: { min: number[]; max: number[] };
  expressions?: NonNullable<GeometryReport["expressions"]>;
  printed: string;
  modules: string[];
  /** What is wrong with the script, and where. */
  wrong?: string;
}

/** JavaScript may take this much, besides what Flesh holds. */
const heapMb = 4096;

/**
 * Runs a script with Flesh. It builds a model, from nothing or from the shapes of `change`. With `model` it reads that saved GLB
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
  /** The pack's modules by name; the report lists the ones the code imported. */
  modules?: Record<string, { path: string; code: string }>;
  references?: Record<string, ScriptImage>;
  abortSignal?: AbortSignal | undefined;
}): Promise<{ model: Buffer; vox?: Buffer; report: GeometryReport }> {
  const folder = fleshHome();
  const saved = options.model ?? options.change;
  if (saved) requireWholeGlb(saved, "The selected revision's GLB");
  const limitMs = currentInvocation()?.timeoutMs ?? 180_000;
  const modules = Object.entries(options.modules ?? {});
  const images = options.references ?? {};
  const job = {
    name: options.name,
    script: options.code,
    // All of them, so that a name that is written wrong can be told from one that isn't there.
    modules: Object.fromEntries(
      modules.flatMap(([name, { path, code }]) => (isPythonFile(path) ? [] : [[name, code]])),
    ),
    ...(options.palette && { palette: coloursOf(options.palette) }),
    references: Object.fromEntries(
      Object.entries(images).map(([id, image]) => [id, pngOf(id, image)]),
    ),
    ...(options.model && { model: options.model }),
    ...(options.change && { change: options.change }),
  };
  const names = Object.fromEntries(Object.entries(images).map(([id, { name }]) => [id, name]));
  const answer = await fleshTurn(
    options.name,
    () => inProcess({ folder, limitMs, names, job }, options.abortSignal),
    options.abortSignal,
  );
  const { glb, printed } = answer;
  // It lists the pictures there are by their IDs.
  const wrong = answer.wrong?.replace(/(?<=in references\. ).+/, (listed) =>
    Object.entries(names).reduce(
      (text, [id, name]) => text.replace(id, `${JSON.stringify(name)} (${id})`),
      listed,
    ),
  );
  if (wrong) {
    const wanted = /can't import "([^"]+)"/.exec(wrong)?.[1]?.replace(/^\.\/|\.[jt]s$/g, "");
    const python =
      wanted && modules.some(([name, { path }]) => name === wanted && isPythonFile(path))
        ? `\nThe pack's module ${wanted} is Python. Write what you need of it as a TypeScript module with another name.`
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
    ...(answer.vox && { vox: Buffer.from(answer.vox) }),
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
    `Reference ${id} is a ${extension.slice(1).toUpperCase()} picture, which a script can't read. Add it to the pack as a PNG or JPEG file.`,
  );
}

/**
 * A process and not a thread: Node can shut one in, and ending it frees everything. It gets
 * nothing of this one's environment, where keys may be.
 */
function inProcess(
  asked: { folder: string; limitMs: number; names: Record<string, string>; job: object },
  abortSignal?: AbortSignal,
): Promise<Answer> {
  const { folder, limitMs } = asked;
  return new Promise((resolve, reject) => {
    const script = fs.realpathSync(fleshProgram("job"));
    const reads = [
      script,
      // What it imports in a checkout; the build puts both in one file.
      path.join(path.dirname(script), "files.ts"),
      path.join(path.dirname(script), "../../../package.json"),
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
    child.send({ engine: process.pid, ...asked });
  });
}
