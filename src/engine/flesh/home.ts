import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fleshFiles } from "./files.ts";

/** Absent in the app's own bundle, which is CommonJS. */
const url = import.meta.url as string | undefined;
const here = url && path.dirname(fileURLToPath(url));

/** Where Flesh and the two programs are: `pnpm build:cli` puts them into cli/, beside the engine's bundle. */
function place(): { folder: string; built: boolean } {
  if (here && url.endsWith(".ts")) return { folder: here, built: false };
  if (here && fs.existsSync(path.join(here, "flesh"))) return { folder: here, built: true };
  const root = process.env.CATKIT_APP_ROOT!;
  const cli = path.join(root, "cli");
  return fs.existsSync(path.join(cli, "flesh"))
    ? { folder: cli, built: true }
    : { folder: path.join(root, "src", "engine", "flesh"), built: false };
}

/** The folder of Flesh. CATKIT_FLESH names another one, to try a Flesh that isn't released yet. */
export function fleshHome(): string {
  const { folder, built } = place();
  return fs.realpathSync(
    process.env.CATKIT_FLESH ?? path.join(folder, built ? "flesh" : "../../../node_modules/flesh"),
  );
}

/** The program that runs a model's script, or the one that measures and draws a finished GLB. */
export function fleshProgram(name: "job" | "looks"): string {
  const { folder, built } = place();
  return path.join(folder, built ? `flesh-${name}.mjs` : `${name}.ts`);
}

type Decode = (
  bytes: Uint8Array,
  mimeType: string,
) => { width: number; height: number; pixels: Uint8Array };

interface Converted {
  bytes: Uint8Array;
  clips: string[];
  missingTextures: string[];
  leftOut: string[];
}

interface Fbx {
  /** `file` finds a picture by its name and by the path `written` in the FBX, which anyone can write. */
  readFbx(
    fbx: Uint8Array,
    options: { file(name: string, written?: string): Uint8Array | undefined; decode: Decode },
  ): Converted;
  writeFbx(
    glb: Uint8Array,
    options: { decode: Decode; clip?: string; vertexColors?: "srgb" | "linear" },
  ): Converted;
}

let fbx: Promise<Fbx> | undefined;
/** Flesh's FBX converter, loaded when the first file needs it. */
export const fleshFbx = (): Promise<Fbx> => (fbx ??= fleshFiles(fleshHome())("fbx"));
