import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const root = path.resolve(import.meta.dirname, "..");

const build = () =>
  execFileSync(
    process.execPath,
    [path.join(root, "node_modules/vite/bin/vite.js"), "build", "-c", "vite.headless.config.mts"],
    { cwd: root, stdio: "pipe" },
  );

/**
 * Builds the page that draws without the studio, from this checkout. A build empties the page's
 * folder first, so test files that run side by side share the first one's.
 */
export async function buildPage(): Promise<void> {
  const run = process.env.CATKIT_TEST_RUN;
  if (!run) return void build();
  const built = path.join(run, "page built");
  try {
    fs.mkdirSync(path.join(run, "page"));
  } catch {
    while (!fs.existsSync(built)) await delay(100);
    return;
  }
  try {
    build();
  } finally {
    fs.writeFileSync(built, "");
  }
}
