import { cp, readdir, rm } from "node:fs/promises";
import path from "node:path";

/** The files the installed app reads, and the licences. The rest serve tests and CatKit's own development. */
const shipped = [
  "LICENSE",
  "THIRD_PARTY_NOTICES.md",
  // The `catkit` command, all that `pnpm build:cli` made, and what it reads.
  "bin",
  "cli",
  "guide",
  "assets/icon.png",
  "fixtures/LICENSE.txt",
  "fixtures/cart.glb",
  "fixtures/lantern.glb",
  "fixtures/reference-library.lock.json",
  "fixtures/rock-large.glb",
  "fixtures/studies",
  "fixtures/tree.glb",
  "scripts/godot_pack_check.gd",
  "scripts/godot_effects.gd",
  "scripts/install_blender_extra_mesh.py",
  "scripts/reference_library.py",
  // THIRD_PARTY_NOTICES.md points at these.
  "src/renderer/assets/fonts/LICENSE.md",
  "src/renderer/assets/oidn/LICENSE.txt",
  "src/renderer/assets/spectrum-icons/LICENSE",
];

/** Copies what CatKit reads from disk, beside app.asar: Blender and Godot can't read inside it. */
export async function copyResources(root: string, resources: string): Promise<void> {
  const blenderScripts = (await readdir(path.join(root, "scripts")))
    .filter((name) => /^blender_\w+\.py$/.test(name))
    .map((name) => `scripts/${name}`);
  for (const file of [...shipped, ...blenderScripts])
    await cp(path.join(root, file), path.join(resources, file), { recursive: true });
}

/** CatKit's interface is English only, so Chromium's other 54 languages go. */
export async function keepEnglishLocale(electron: string): Promise<void> {
  const locales = path.join(electron, "locales");
  for (const name of await readdir(locales))
    if (name !== "en-US.pak") await rm(path.join(locales, name));
}
