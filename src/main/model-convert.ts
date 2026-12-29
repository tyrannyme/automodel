import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { validateBytes } from "gltf-validator";
import { importFbx } from "./import/fbx.ts";
import { importVox } from "./import/vox.ts";
import { glbClips } from "../shared/glb-clips.ts";
import { currentInvocation } from "../engine/context.ts";
import { requireWholeGlb } from "./glb-check.ts";
import { rigFleshParts } from "./glb-parts.ts";
import { blenderCommand, blenderScript, blenderStartError } from "./blender.ts";
import { temporaryFolder } from "./temporary.ts";
import { writeWhole } from "./whole-file.ts";
import { lowerPriority } from "./low-priority.ts";

/** Textures the conversion could not find, and the clips written to an FBX. */
export interface ConvertResult {
  missingTextures: string[];
  clips: string[];
  /** Maps of the model's materials that an FBX has no place for, such as "Iron: Metallic, Roughness". */
  leftOut: string[];
  /** The version of the Blender that converted it. */
  blender?: string;
  /** For a .vox input: how many voxels, the extent in voxels (x, y, z) and colours. */
  voxels?: { count: number; size: number[]; colors: number };
}

function nativeImport(input: string, output: string) {
  return /\.(vox|fbx)$/i.test(input) && /\.glb$/i.test(output);
}

async function importFile(input: string, output: string, overwrite: boolean) {
  currentInvocation()?.signal?.throwIfAborted();
  let converted;
  try {
    converted = /\.vox$/i.test(input) ? importVox(input) : importFbx(input);
    const { issues } = await validateBytes(converted.bytes, { format: "glb", maxIssues: 256 });
    if (issues.numErrors) {
      const fault = issues.messages.find((issue) => issue.severity === 0);
      throw new Error("Invalid converted GLB. " + (fault?.message ?? "Re-export the model."));
    }
  } catch (error) {
    if (error instanceof Error)
      throw new Error(`CatKit could not convert ${path.basename(input)}: ${error.message}`, {
        cause: error,
      });
    throw error;
  }
  const { bytes, ...result } = converted;
  currentInvocation()?.signal?.throwIfAborted();
  writeWhole(output, bytes, { overwrite });
  return result;
}

export function convertModel(
  input: string,
  output: string,
  timeoutMs = 120_000,
): Promise<ConvertResult> {
  if (nativeImport(input, output)) return importFile(input, output, true);
  return runConverter([input, output], output, timeoutMs);
}

function runConverter(
  args: string[],
  output: string,
  timeoutMs: number,
  signal = currentInvocation()?.signal,
): Promise<ConvertResult> {
  const [blender, ...before] = blenderCommand() as [string, ...string[]];
  return new Promise((resolve, reject) => {
    const child = spawn(
      blender,
      [
        ...before,
        "--background",
        "--factory-startup",
        "--python",
        blenderScript("blender_convert.py"),
        "--",
        ...args,
      ],
      {
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        ...(signal && { signal, killSignal: "SIGKILL" }),
      },
    );
    lowerPriority(child);
    let log = "";
    const keep = (chunk: Buffer) => {
      log = (log + chunk.toString()).slice(-16_000);
    };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    const timeout = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.on("error", (error) => {
      clearTimeout(timeout);
      reject(blenderStartError(error));
    });
    child.on("close", (code, signal) => {
      clearTimeout(timeout);
      const line = log.split("\n").findLast((item) => item.startsWith("CATKIT_RESULT "));
      const result = line
        ? (JSON.parse(line.slice("CATKIT_RESULT ".length)) as {
            ok: boolean;
            error?: string;
            missingTextures?: string[];
            clips?: string[];
            leftOut?: string[];
            blender?: string;
          })
        : null;
      if (result?.ok && code === 0 && fs.existsSync(output))
        resolve({
          missingTextures: result.missingTextures ?? [],
          clips: result.clips ?? [],
          leftOut: result.leftOut ?? [],
          ...(result.blender && { blender: result.blender }),
        });
      else if (signal === "SIGKILL") reject(new Error("Blender model conversion timed out."));
      else
        reject(
          new Error(
            `Blender could not convert ${args[0] === "--fbx-batch" ? "the FBX files" : path.basename(args[0]!)}: ${result?.error ?? log.slice(-2000)}`,
          ),
        );
    });
  });
}

/**
 * Writes the converted file atomically, so concurrent callers never see a partial
 * model. Blender opens an FBX again and fails the conversion if its textures, meshes,
 * names, size or clips differ from the model's. One made from a GLB must keep every clip.
 * A file that is there by the end stays, unless `overwrite` says to replace it.
 */
export async function convertModelFile(
  input: string,
  output: string,
  overwrite = false,
): Promise<ConvertResult> {
  if (nativeImport(input, output)) return importFile(input, output, overwrite);
  if (/\.glb$/i.test(input)) requireWholeGlb(fs.readFileSync(input), path.basename(input));
  const directory = temporaryFolder("convert");
  try {
    // An FBX names the folder of its textures after itself.
    const temporary = path.join(directory, path.basename(output));
    let source = input;
    if (/\.glb$/i.test(input) && /\.fbx$/i.test(output)) {
      source = path.join(fs.mkdtempSync(path.join(directory, "from-")), path.basename(input));
      fs.writeFileSync(source, rigFleshParts(fs.readFileSync(input)));
    }
    const convert = () => convertModel(source, temporary);
    const result = await (currentInvocation()?.blenderTurn(
      `${path.basename(input)} conversion`,
      convert,
    ) ?? convert());
    if (/\.glb$/i.test(input) && /\.fbx$/i.test(output)) {
      checkClips(fs.readFileSync(input), result.clips);
    }
    writeWhole(output, fs.readFileSync(temporary), { overwrite });
    return result;
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

function checkClips(glb: Uint8Array, clips: string[]) {
  const lost = glbClips(glb)
    .map((clip) => clip.name)
    .filter((name) => !clips.includes(name));
  if (lost.length)
    throw new Error(
      `The FBX would lose the ${lost.join(", ")} ${lost.length === 1 ? "clip" : "clips"}. Only clips that move jointed parts through one rig convert to FBX.`,
    );
}

/** One short Blender turn. Each model starts in an empty scene and must pass its own round trip. */
export async function convertFbxBatch(
  sources: string[],
  save: (index: number, glb: Buffer, fbx: Buffer, blender: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  const folder = temporaryFolder("fbx");
  try {
    // Convert exactly the bytes that we checked and will hash, even while waiting for Blender.
    const originals: Buffer[] = [];
    const files = sources.map((source, index) => {
      const bytes = fs.readFileSync(source);
      originals.push(bytes);
      requireWholeGlb(bytes, path.basename(source));
      const directory = path.join(folder, String(index));
      fs.mkdirSync(directory);
      const input = path.join(directory, path.basename(source));
      fs.writeFileSync(input, rigFleshParts(bytes));
      return [input, input.replace(/\.glb$/i, ".checked.fbx")] as const;
    });
    const request = path.join(folder, "inputs.json");
    const output = path.join(folder, "results.json");
    fs.writeFileSync(request, JSON.stringify(files));
    const convert = () =>
      runConverter(["--fbx-batch", request, output], output, 120_000 * files.length, signal);
    const { blender } = await (currentInvocation()?.blenderTurn(
      "Release FBX conversion",
      convert,
      signal,
    ) ?? convert());
    if (!blender) throw new Error("Blender did not report its version.");
    const results = JSON.parse(fs.readFileSync(output, "utf8")) as {
      clips: string[];
      error?: string;
    }[];
    for (const [index, [input, made]] of files.entries()) {
      const result = results[index]!;
      if ("error" in result) throw new Error(`${path.basename(input)}: ${result.error}`);
      const glb = originals[index]!;
      checkClips(glb, result.clips);
      save(index, glb, fs.readFileSync(made), blender);
    }
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}
