import fs from "node:fs";
import path from "node:path";
import { readFile } from "./glb.ts";

/**
 * A file that a model names, if it is in the model's own folder or below. A link that leads out of
 * the folder isn't followed: a model from someone else can't bring in a file of yours.
 */
export function besideModel(model: string, relative: string): Uint8Array | undefined {
  const folder = fs.realpathSync(path.dirname(model));
  const file = path.join(folder, relative);
  if (!fs.existsSync(file)) return undefined;
  const real = fs.realpathSync(file);
  return real.startsWith(folder + path.sep) && fs.statSync(real).isFile()
    ? readFile(real, 80 * 1024 * 1024)
    : undefined;
}

/** A picture by its name alone, from the model's folder or one straight below, such as `textures`. */
export function pictureBeside(model: string, name: string): Uint8Array | undefined {
  const folders = fs
    .readdirSync(path.dirname(model), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  for (const folder of ["", ...folders]) {
    const found = besideModel(model, path.join(folder, path.basename(name)));
    if (found) return found;
  }
  return undefined;
}
