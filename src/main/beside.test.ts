import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pictureBeside } from "./import/beside.ts";

test("pictures of the same name are told apart by the folders a model names", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "catkit-beside-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const folder = path.join(root, "crate");
  for (const name of ["maps/iron/color.png", "maps/wood/color.png", "color.png", "../secret.png"]) {
    fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    fs.writeFileSync(path.join(folder, name), name);
  }
  const model = path.join(folder, "crate.fbx");
  const found = (written?: string, name = "color.png") => {
    const bytes = pictureBeside(model, name, written);
    return bytes && Buffer.from(bytes).toString();
  };
  assert.equal(found("C:\\art\\crate\\maps\\wood\\color.png"), "maps/wood/color.png");
  assert.equal(found("../maps/iron/color.png"), "maps/iron/color.png");
  assert.equal(found("/elsewhere/color.png"), "color.png");
  assert.equal(found(), "color.png");
  assert.equal(found("../secret.png", "secret.png"), undefined);
  assert.equal(found(path.join(root, "secret.png"), "secret.png"), undefined);
});
