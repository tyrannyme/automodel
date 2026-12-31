import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { readUserProfile, saveUserProfile } from "../main/user-profile.ts";
import { changeSetting, readSettings } from "./settings.ts";

// Two CatKits on one profile save at the same moment. Failures here name keys, never a file's text.

function profile(t: TestContext): string {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "catkit profile "));
  t.after(() => fs.rmSync(userData, { recursive: true, force: true, maxRetries: 10 }));
  return userData;
}

const saved = (userData: string, name: string) =>
  JSON.parse(fs.readFileSync(path.join(userData, name), "utf8"));

/**
 * Runs `mine`, and while it is about to write `name`, `theirs` in another process. That one gets
 * time to finish first if nothing makes it wait. Both must succeed.
 */
async function together(
  t: TestContext,
  userData: string,
  name: string,
  mine: () => void,
  theirs: string,
) {
  const signs = { ready: path.join(userData, "ready"), done: path.join(userData, "done") };
  const module = (file: string) => JSON.stringify(new URL(file, import.meta.url).href);
  const script = `
    import fs from "node:fs";
    import { changeSetting } from ${module("./settings.ts")};
    import { saveUserProfile } from ${module("../main/user-profile.ts")};
    const [userData, ready, done] = process.argv.slice(1);
    fs.writeFileSync(ready, "");
    ${theirs};
    fs.writeFileSync(done, "");
  `;
  const until = (file: string, ms: number) => {
    const end = Date.now() + ms;
    const cell = new Int32Array(new SharedArrayBuffer(4));
    while (!fs.existsSync(file) && Date.now() < end) Atomics.wait(cell, 0, 0, 5);
  };
  let exited: Promise<number | null> | undefined;
  const write = fs.writeFileSync;
  const mock = t.mock.method(fs, "writeFileSync", (...args: Parameters<typeof write>) => {
    const file = String(args[0]);
    if (!exited && path.basename(file).startsWith(name) && !file.includes(".lock")) {
      const child = spawn(
        process.execPath,
        ["--input-type=module", "-e", script, userData, signs.ready, signs.done],
        { stdio: ["ignore", "ignore", "inherit"] },
      );
      exited = new Promise((resolve) => child.once("exit", resolve));
      until(signs.ready, 10_000);
      until(signs.done, 300);
    }
    return write(...args);
  });
  mine();
  mock.mock.restore();
  assert.equal(await exited, 0);
}

test("a setting isn't undone by another saved at the same moment", async (t) => {
  const userData = profile(t);
  changeSetting(userData, "review.by", "person");
  await together(
    t,
    userData,
    "settings.json",
    () => changeSetting(userData, "review.by", "agent"),
    `changeSetting(userData, "review.by", "off")`,
  );
  const settings = saved(userData, "settings.json");
  assert.equal(settings.review.by, "off");
});

test("settings saved for a model that judged, for paid work and for Blender still open", (t) => {
  const userData = profile(t);
  const old = {
    review: { by: "model" },
    paid: { mode: "ask", dailyLimitUsd: 5 },
    models: { engine: "blender" },
    blender: { workers: 2 },
  };
  fs.writeFileSync(path.join(userData, "settings.json"), JSON.stringify(old));
  assert.equal(readSettings(userData).review.by, "agent");
  assert.throws(() => changeSetting(userData, "review.by", "model"));
  changeSetting(userData, "review.by", "person");
  assert.deepEqual(saved(userData, "settings.json"), { ...old, review: { by: "person" } });
});

test("a profile is saved whole, after whoever saves it already", async (t) => {
  const userData = profile(t);
  await together(
    t,
    userData,
    "profile.json",
    () => saveUserProfile(userData, { name: "Ada" }),
    `saveUserProfile(userData, { name: "Bob", license: "CC0" })`,
  );
  // The other one started later, so its answer stands.
  assert.deepEqual(readUserProfile(userData), { name: "Bob", license: "CC0" });
  const write = fs.writeFileSync;
  t.mock.method(fs, "writeFileSync", (...args: Parameters<typeof write>) => {
    if (String(args[0]).includes(".lock")) return write(...args);
    write(args[0], String(args[1]).slice(0, 5));
    throw Object.assign(new Error("ENOSPC"), { code: "ENOSPC" });
  });
  assert.throws(() => saveUserProfile(userData, { name: "Ada" }), /ENOSPC/);
  assert.deepEqual(readUserProfile(userData), { name: "Bob", license: "CC0" });
});
