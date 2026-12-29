import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { validateBytes } from "gltf-validator";
import { inspectGlbComplexity } from "../shared/glb-complexity.ts";
import { parseGlb } from "../shared/glb.ts";
import { convertModelFile } from "./model-convert.ts";

function files(t: TestContext, extension: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "catkit-read-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const source = path.join(dir, "part." + extension),
    output = path.join(dir, "part.glb");
  async function convert(bytes: string | Buffer) {
    fs.writeFileSync(source, bytes);
    const result = await convertModelFile(source, output);
    const glb = fs.readFileSync(output);
    const { issues } = await validateBytes(glb);
    assert.equal(issues.numErrors, 0, JSON.stringify(issues.messages));
    await convertModelFile(source, output, true);
    assert.deepEqual(fs.readFileSync(output), glb);
    return {
      result,
      glb,
      ...(parseGlb(glb) as { document: Record<string, any>; binary: Uint8Array }),
    };
  }
  return { source, output, convert };
}

function ints(...values: number[]) {
  const bytes = Buffer.alloc(values.length * 4);
  values.forEach((n, i) => bytes.writeInt32LE(n, 4 * i));
  return bytes;
}
const join = (...items: (string | Buffer)[]) =>
  Buffer.concat(items.map((item) => (typeof item === "string" ? Buffer.from(item) : item)));
const chunk = (id: string, body: Buffer) => join(id, ints(body.length, 0), body);
const vox = (...parts: Buffer[]) =>
  join("VOX ", ints(150), "MAIN", ints(0, Buffer.concat(parts).length), ...parts);
const bar = [
  chunk("SIZE", ints(2, 1, 1)),
  chunk("XYZI", join(ints(2), Buffer.from([0, 0, 0, 1, 1, 0, 0, 1]))),
];

test("VOX turns a bar, omits a hidden layer declared last and merges matching faces", async (t) => {
  const { convert } = files(t, "vox");
  const { result, glb, document } = await convert(
    vox(
      ...bar,
      chunk("nGRP", ints(0, 0, 2, 1, 2)),
      chunk("nTRN", join(ints(1, 0, 3, -1, 0, 1, 1, 2), "_r", ints(2), "17")),
      chunk("nTRN", ints(2, 0, 4, -1, 1, 1, 0)),
      chunk("nSHP", ints(3, 0, 1, 0, 0)),
      chunk("nSHP", ints(4, 0, 1, 0, 0)),
      chunk("LAYR", join(ints(1, 1, 7), "_hidden", ints(1), "1", ints(-1))),
    ),
  );
  assert.deepEqual(result.voxels, { count: 2, size: [1, 2, 1], colors: 1 });
  assert.equal(document.nodes[0].name, "part");
  const facts = inspectGlbComplexity(glb);
  assert.equal(facts.triangles, 12);
  assert.deepEqual(facts.bounds, { min: [-1 / 32, 0, -1 / 16], max: [1 / 32, 1 / 16, 1 / 16] });
});

test("VOX rejects a cut chunk, a cyclic graph and an impossible cell count before writing", async (t) => {
  const { convert, output } = files(t, "vox");
  for (const bytes of [
    vox(...bar).subarray(0, -1),
    vox(...bar, chunk("nGRP", ints(0, 0, 1, 0))),
    vox(bar[0], chunk("XYZI", ints(2147483647))),
  ]) {
    await assert.rejects(convert(bytes), /could not convert part.vox/);
    assert.ok(!fs.existsSync(output));
  }
});
