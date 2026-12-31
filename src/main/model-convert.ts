import fs from "node:fs";
import path from "node:path";
import { validateBytes } from "gltf-validator";
import { pictureBeside } from "./import/beside.ts";
import { readFile } from "./import/glb.ts";
import { importGltf } from "./import/gltf.ts";
import { importVox } from "./import/vox.ts";
import { currentInvocation } from "../engine/context.ts";
import { fleshFbx } from "../engine/flesh/home.ts";
import { decodeJpeg } from "../engine/lib/image-limits.ts";
import { maxModelBytes, requireWholeGlb } from "./glb-check.ts";
import { writeWhole } from "./whole-file.ts";

/** Textures the conversion could not find, and the clips written to an FBX. */
export interface ConvertResult {
  missingTextures: string[];
  clips: string[];
  /** Maps of the model's materials that an FBX has no place for, such as "Iron: metallic, roughness". */
  leftOut: string[];
  /** For a .vox input: how many voxels, the extent in voxels (x, y, z) and colours. */
  voxels?: { count: number; size: number[]; colors: number };
}

type Converted = ConvertResult & { bytes: Uint8Array };

/** For Flesh, which reads PNGs itself. */
const decode = (bytes: Uint8Array, mimeType: string) => {
  if (mimeType !== "image/jpeg") throw new Error(`Save its ${mimeType} pictures as PNG or JPEG.`);
  const { width, height, data } = decodeJpeg(bytes);
  return { width, height, pixels: data };
};

async function importFbx(input: string) {
  const { readFbx } = await fleshFbx();
  return readFbx(readFile(input, maxModelBytes), {
    file: (name, written) => pictureBeside(input, name, written),
    decode,
  });
}

const importers: Record<string, (input: string) => Converted | Promise<Converted>> = {
  ".fbx": importFbx,
  ".gltf": importGltf,
  ".vox": importVox,
};

async function importFile(input: string, output: string, overwrite: boolean) {
  currentInvocation()?.signal?.throwIfAborted();
  let converted;
  try {
    converted = await importers[path.extname(input).toLowerCase()]!(input);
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

interface FbxFor {
  /** Vertex colours as Unreal reads them. */
  unreal?: boolean;
  /** Only this one of its clips. */
  clip?: string;
}

/** Convert the same bytes that the release cache will hash. */
async function convertFbx(bytes: Uint8Array, name: string, { unreal, clip }: FbxFor = {}) {
  requireWholeGlb(bytes, name);
  const { writeFbx } = await fleshFbx();
  try {
    return writeFbx(bytes, {
      decode,
      ...(clip !== undefined && { clip }),
      ...(unreal && { vertexColors: "linear" }),
    });
  } catch (error) {
    throw new Error(`${name}: ${(error as Error).message}`, { cause: error });
  }
}

export async function exportFbx(
  bytes: Uint8Array,
  name: string,
  output: string,
  { overwrite = false, ...target }: FbxFor & { overwrite?: boolean } = {},
): Promise<ConvertResult> {
  const { bytes: fbx, ...result } = await convertFbx(bytes, name, target);
  writeWhole(output, fbx, { overwrite });
  return result;
}

/**
 * Makes a GLB of a .fbx, .gltf or .vox, or an FBX of a GLB. Publishes only a complete file; one that
 * appeared meanwhile stays unless overwrite is set.
 */
export async function convertModelFile(
  input: string,
  output: string,
  overwrite = false,
): Promise<ConvertResult> {
  if (!/\.glb$/i.test(input)) return importFile(input, output, overwrite);
  const bytes = await fs.promises.readFile(input);
  return exportFbx(bytes, path.basename(input), output, { overwrite });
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
    const { bytes } = await convertFbx(glb, path.basename(source));
    save(index, glb, Buffer.from(bytes));
  }
}
