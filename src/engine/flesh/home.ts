import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fleshFiles } from "./files.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
/** `pnpm build:cli` puts Flesh and the two programs into cli/, beside the engine's bundle. */
const built = !import.meta.url.endsWith(".ts");
const inApp = path.join(process.env.CATKIT_APP_ROOT ?? here, "cli");
const beside = built && !fs.existsSync(path.join(here, "flesh")) ? inApp : here;

/** The folder of Flesh. CATKIT_FLESH names another one, to try a Flesh that isn't released yet. */
export const fleshHome = (): string =>
  fs.realpathSync(
    process.env.CATKIT_FLESH ?? path.join(beside, built ? "flesh" : "../../../node_modules/flesh"),
  );

/** The program that runs a model's script, or the one that measures and draws a finished GLB. */
export const fleshProgram = (name: "job" | "looks"): string =>
  path.join(beside, built ? `flesh-${name}.mjs` : `${name}.ts`);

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
  /** `file` finds a picture beside the FBX by its name. */
  readFbx(
    fbx: Uint8Array,
    options: { file(name: string): Uint8Array | undefined; decode: Decode },
  ): Converted;
  writeFbx(glb: Uint8Array, options: { decode: Decode }): Converted;
}

let fbx: Promise<Fbx> | undefined;
/** Flesh's FBX converter, loaded when the first file needs it. */
export const fleshFbx = (): Promise<Fbx> => (fbx ??= fleshFiles(fleshHome())("fbx"));
