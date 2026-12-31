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

/**
 * A picture that a model names. `written` is where it was on the computer that wrote the model, such
 * as `C:\art\wood\color.png`: the longest end of it that is in the model's folder is that picture.
 * Else it is found by its name alone, in the folder or one straight below, such as `textures`.
 */
export function pictureBeside(model: string, name: string, written = ""): Uint8Array | undefined {
  const parts = written.split(/[\\/]+/).filter((part) => part && part !== ".");
  const end = parts.slice(parts.lastIndexOf("..") + 1);
  while (end.length > 1) {
    const found = besideModel(model, end.join("/"));
    if (found) return found;
    end.shift();
  }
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
