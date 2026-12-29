import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { deflateSync } from "node:zlib";
import { readFbx } from "./import/fbx-tree.ts";

function binary(version: number, big: boolean, count = 3) {
  const bytes = Buffer.alloc(500);
  bytes.write("Kaydara FBX Binary  \0\x1a");
  bytes[22] = Number(big);
  const view = new DataView(bytes.buffer);
  let at = 23;
  const u32 = (n: number) => {
    view.setUint32(at, n, !big);
    at += 4;
  };
  u32(version);
  const width = version >= 7500 ? 8 : 4;
  function node(name: string, body: () => void, properties = 0) {
    const start = at;
    at += width * 3;
    bytes[at++] = name.length;
    at += bytes.write(name, at);
    const begin = at;
    body();
    [at, properties, properties ? at - begin : 0].forEach((n, i) => {
      if (width === 8) view.setBigUint64(start + i * width, BigInt(n), !big);
      else view.setUint32(start + i * width, n, !big);
    });
  }
  const end = () => {
    at += 3 * width + 1;
  };
  node("Objects", () => {
    node(
      "Model",
      () => {
        bytes[at++] = 76;
        view.setBigInt64(at, 9007199254740993n, !big);
        at += 8;
      },
      1,
    );
    node(
      "Data",
      () => {
        const array = Buffer.alloc(12);
        new DataView(array.buffer).setInt32(8, 42, !big);
        const compressed = deflateSync(array);
        bytes[at++] = 105;
        u32(count);
        u32(1);
        u32(compressed.length);
        at += compressed.copy(bytes, at);
      },
      1,
    );
    end();
  });
  end();
  return bytes.subarray(0, at);
}
test("FBX record widths, byte orders, exact object IDs and bounded compressed arrays", (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "catkit-binary-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const file = path.join(folder, "mesh.fbx");
  for (const version of [6100, 7400, 7500, 7700])
    for (const big of [false, true]) {
      fs.writeFileSync(file, binary(version, big));
      const scene = readFbx(file);
      assert.ok(scene.objects.has("9007199254740993"));
      assert.deepEqual(scene.root.get("Objects")!.numbers("Data"), [0, 0, 42]);
    }
  for (const invalid of [
    binary(7400, false, 1),
    binary(7500, false, 0xffffffff),
    binary(7700, true).subarray(0, -5),
  ]) {
    fs.writeFileSync(file, invalid);
    assert.throws(() => readFbx(file), /FBX/);
  }
});
