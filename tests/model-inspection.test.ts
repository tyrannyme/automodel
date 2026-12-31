import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { imageSize } from "../src/engine/lib/image-limits.ts";
import { renderPreview, type ModelView } from "../src/engine/lib/model-preview.ts";
import { runFleshJob } from "../src/engine/lib/flesh-job.ts";
import { inspectionGlb } from "../src/engine/lib/inspection-glb.ts";
import { decodePng } from "../src/engine/lib/glb-palette.ts";

const fixture = (name: string) =>
  fs.readFileSync(new URL(`../fixtures/${name}.glb`, import.meta.url));
const look = async (model: Buffer, view: ModelView, inspectAt?: number) => {
  const drawn = await renderPreview({ model, view, inspectAt });
  const picture = Buffer.from(drawn.previewBase64, "base64");
  const { width, height } = imageSize(picture)!;
  return { ...drawn, picture, size: [width, height] };
};

test("a view is one picture beside the model's numbers, and a review is a sheet of five", async () => {
  const model = fixture("lantern");
  const [front, review] = await Promise.all([look(model, "front"), look(model, "review")]);
  assert.deepEqual(front.size, [768, 768]);
  assert.deepEqual(review.size, [1536, 1024]);
  assert.ok(front.report.triangles > 0 && front.report.materials.length > 0);
  assert.equal(review.reviewLayout!.panels.length, 5);
});

test("a clip is drawn at the moment asked for", async () => {
  const worm = fixture("skinned-worm");
  const moment = (seconds: number) =>
    look(inspectionGlb(worm, undefined, "sway", seconds), "front", seconds);
  const [start, later] = await Promise.all([moment(0), moment(0.5)]);
  assert.ok(!start.picture.equals(later.picture));
  assert.notDeepEqual(start.report.bounds, later.report.bounds);
});

test("the preview fits a cube, a pole and a flat tile to the frame", async () => {
  for (const size of ["1, 1, 1", "0.1, 4, 0.1", "3, 0.05, 3"]) {
    const { model } = await runFleshJob({
      name: "Box",
      code: `import { box } from "flesh";\nexport default { Box: box(${size}).at(5, 1, -2) };`,
    });
    const { picture } = await look(model, "perspective");
    const { width, height, rgba: data } = decodePng(picture);
    const [across, along] = [new Set<number>(), new Set<number>()];
    for (let at = 0; at < width * height; at += 1) {
      if ([0, 1, 2].every((channel) => Math.abs(data[at * 4 + channel]! - data[channel]!) < 4))
        continue;
      across.add(at % width);
      along.add(Math.floor(at / width));
    }
    const margins = [across, along].flatMap((places) => [
      Math.min(...places) / width,
      1 - Math.max(...places) / width,
    ]);
    const tightest = Math.min(...margins);
    assert.ok(tightest > 0.02 && tightest < 0.07, `${size}: ${margins}`);
  }
});

test("a portrait follows the rigged head, from the front and both sides", async () => {
  const { contactLayout } = await look(fixture("humanoid-adult"), "portrait");
  const portraits = contactLayout!.panels.flatMap((panel) =>
    panel.kind === "portrait" ? [panel] : [],
  );
  assert.equal(portraits.length, 3);
  const [front, left, right] = portraits;
  assert.ok(front!.location[2] > 1.2);
  assert.ok(left!.camera[0] < front!.camera[0] && right!.camera[0] > front!.camera[0]);
});
