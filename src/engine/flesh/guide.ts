import fs from "node:fs";
import path from "node:path";
import { fleshHome } from "./home.ts";

/** Flesh's own guide. Its command prints more pages, which are topics here. */
export const fleshGuide = (): string =>
  fs
    .readFileSync(path.join(fleshHome(), "docs", "guide.md"), "utf8")
    .replaceAll(/`flesh guide ([\w-]+)`/g, '`guide { topic: "$1" }`');

/** One of its other pages, `moving`, or a whole script to learn from, such as `gardener`. */
export function fleshPage(name: string): string | undefined {
  if (!/^[\w-]+$/.test(name)) return undefined;
  const file = [
    path.join(fleshHome(), "examples", `${name}.ts`),
    ...(name === "moving" ? [path.join(fleshHome(), "docs", "moving.md")] : []),
  ].find((at) => fs.existsSync(at));
  return file && fs.readFileSync(file, "utf8");
}
