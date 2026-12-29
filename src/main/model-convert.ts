import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { validateBytes } from "gltf-validator";
import { importFbx } from "./import/fbx.ts";
import { importVox } from "./import/vox.ts";
import { writeFbx } from "./fbx/write.ts";
import { currentInvocation } from "../engine/context.ts";
import { requireWholeGlb } from "./glb-check.ts";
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

/** Only a glTF with files beside it and copies of Blender scenes need a Blender process. */
function runConverter(
  input: string,
  output: string,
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
        input,
        output,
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
    const timeout = setTimeout(() => child.kill("SIGKILL"), 120_000);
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
            blender?: string;
          })
        : null;
      if (result?.ok && code === 0 && fs.existsSync(output))
        resolve({
          missingTextures: result.missingTextures ?? [],
          clips: [],
          leftOut: [],
          ...(result.blender && { blender: result.blender }),
        });
      else if (signal === "SIGKILL") reject(new Error("Blender model conversion timed out."));
      else
        reject(
          new Error(
            `Blender could not convert ${path.basename(input)}: ${result?.error ?? log.slice(-2000)}`,
          ),
        );
    });
  });
}

/** Convert the same bytes that the release cache will hash. */
function convertFbx(bytes: Uint8Array, name: string) {
  requireWholeGlb(bytes, name);
  try {
    return writeFbx(bytes);
  } catch (error) {
    throw new Error(`${name}: ${(error as Error).message}`, { cause: error });
  }
}

export function exportFbx(
  bytes: Uint8Array,
  name: string,
  output: string,
  overwrite = false,
): ConvertResult {
  const { fbx, clips, leftOut } = convertFbx(bytes, name);
  writeWhole(output, fbx, { overwrite });
  return { missingTextures: [], clips, leftOut };
}

/** Publish only a complete file. A file that appeared meanwhile stays unless overwrite is set. */
export async function convertModelFile(
  input: string,
  output: string,
  overwrite = false,
): Promise<ConvertResult> {
  if (nativeImport(input, output)) return importFile(input, output, overwrite);
  if (/\.glb$/i.test(input)) {
    const bytes = await fs.promises.readFile(input);
    if (/\.fbx$/i.test(output)) return exportFbx(bytes, path.basename(input), output, overwrite);
    requireWholeGlb(bytes, path.basename(input));
  }
  const directory = temporaryFolder("convert");
  try {
    const temporary = path.join(directory, path.basename(output));
    const convert = () => runConverter(input, temporary);
    const result = await (currentInvocation()?.blenderTurn(
      `${path.basename(input)} conversion`,
      convert,
    ) ?? convert());
    writeWhole(output, fs.readFileSync(temporary), { overwrite });
    return result;
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

/** Read one at a time, yielding to cancellation and other jobs between pieces. */
export async function convertFbxBatch(
  sources: string[],
  save: (index: number, glb: Buffer, fbx: Buffer) => void,
  signal = currentInvocation()?.signal,
): Promise<void> {
  for (const [index, source] of sources.entries()) {
    signal?.throwIfAborted();
    const glb = await fs.promises.readFile(source, { signal });
    const { fbx } = convertFbx(glb, path.basename(source));
    save(index, glb, fbx);
  }
}
