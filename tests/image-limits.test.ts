import assert from "node:assert/strict";
import test from "node:test";
import jpeg from "jpeg-js";
import { decodePng } from "../src/engine/lib/glb-palette.ts";
import { decodeJpeg, encodePng, imageSize, shrink } from "../src/engine/lib/image-limits.ts";

/** A picture whose left half is red and right half blue, so a resize shows what it kept. */
function split(width: number, height: number) {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      rgba.set(x < width / 2 ? [255, 0, 0, 255] : [0, 0, 255, 255], (y * width + x) * 4);
  return rgba;
}
const png = (width: number, height: number) => encodePng(split(width, height), { width, height });
const photo = (width: number, height: number) =>
  jpeg.encode({ data: split(width, height), width, height }, 90).data;

test("image sizes come from the header of each format", () => {
  assert.deepEqual(imageSize(png(40, 30)), { format: "png", width: 40, height: 30 });
  assert.deepEqual(imageSize(photo(40, 30)), { format: "jpeg", width: 40, height: 30 });
  const gif = Buffer.from("GIF89a\x28\x00\x1e\x00\x00\x00\x00", "latin1");
  assert.deepEqual(imageSize(gif), { format: "gif", width: 40, height: 30 });
  const webp = Buffer.alloc(30);
  webp.write("RIFF", 0, "ascii");
  webp.write("WEBP", 8, "ascii");
  webp.write("VP8X", 12, "ascii");
  webp.writeUIntLE(3999, 24, 3);
  webp.writeUIntLE(1999, 27, 3);
  assert.deepEqual(imageSize(webp), { format: "webp", width: 4000, height: 2000 });
  assert.equal(imageSize(Buffer.from("not an image")), undefined);
});

test("a picture keeps its colours where they were when it shrinks", () => {
  const to = { width: 200, height: 720 };
  const rgba = shrink(split(1000, 3600), { width: 1000, height: 3600 }, to);
  assert.equal(rgba.length, 200 * 720 * 4);
  assert.deepEqual([...rgba.subarray(0, 4)], [255, 0, 0, 255]);
  assert.deepEqual([...rgba.subarray(-4)], [0, 0, 255, 255]);
});

test("a picture reads back as it was written", () => {
  const { width, height, rgba } = decodePng(png(40, 30));
  assert.deepEqual([width, height], [40, 30]);
  assert.deepEqual([...rgba], [...split(40, 30)]);
  const jpg = decodeJpeg(photo(40, 30));
  assert.deepEqual([jpg.width, jpg.height], [40, 30]);
});
