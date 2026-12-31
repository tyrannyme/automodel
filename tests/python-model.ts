import fs from "node:fs";
import path from "node:path";
import type { Pack } from "../src/shared/pack.ts";

/**
 * Turns the newest version of a model into one that Blender made from Python, as packs from
 * then keep them: its script is a `.py` file, beside a `.blend`. `modules` are Python too.
 */
export function madeWithPython(
  library: string,
  packId: string,
  modelId: string,
  made: { script: string; blend?: string; modules?: Record<string, string> },
): void {
  const folder = path.join(library, "packs", packId);
  const manifest = path.join(folder, "pack.json");
  const pack = JSON.parse(fs.readFileSync(manifest, "utf8")) as Pack;
  const revision = pack.models.find(({ id }) => id === modelId)!.revisions.at(-1)!;
  const file = (ending: string, text: string) => {
    const relative = revision.path.replace(/\.glb$/, ending);
    fs.writeFileSync(path.join(folder, relative), text);
    return relative;
  };
  if (revision.scriptPath) fs.rmSync(path.join(folder, revision.scriptPath));
  revision.source = "blender";
  revision.scriptBase = "empty";
  revision.scriptPath = file(".py", made.script);
  if (made.blend) revision.blendPath = file(".blend", made.blend);
  for (const [name, code] of Object.entries(made.modules ?? {})) {
    const relative = `modules/${name}/0123456789ab.py`;
    fs.mkdirSync(path.join(folder, path.dirname(relative)), { recursive: true });
    fs.writeFileSync(path.join(folder, relative), code);
    (pack.modules ??= []).push({ name, path: relative, updatedAt: revision.createdAt });
    revision.modules = { ...revision.modules, [name]: relative };
  }
  fs.writeFileSync(manifest, JSON.stringify(pack, null, 2));
}
