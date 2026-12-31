import path from "node:path";
import { imageSize } from "../../engine/lib/image-limits.ts";
import { writeGlb } from "../../shared/glb.ts";
import { maxModelBytes } from "../glb-check.ts";
import { besideModel } from "./beside.ts";
import { check, readFile } from "./glb.ts";

/** Puts a .gltf and the buffers and pictures beside it into one GLB. The rest stays as written. */
export function importGltf(file: string) {
  const document = JSON.parse(new TextDecoder().decode(readFile(file, maxModelBytes)));
  check(document?.asset?.version?.startsWith("2."), "Expected glTF 2.0.");
  const read = (uri: string): Uint8Array | undefined =>
    uri.startsWith("data:")
      ? Buffer.from(uri.slice(uri.indexOf(",") + 1), "base64")
      : besideModel(file, decodeURIComponent(uri));

  const chunks: Uint8Array[] = [];
  let length = 0;
  const add = (bytes: Uint8Array): number => {
    const start = length;
    const gap = -bytes.length & 3;
    chunks.push(bytes, Buffer.alloc(gap));
    length += bytes.length + gap;
    check(length <= maxModelBytes, "The model with its files is over 80 MB. Use smaller textures.");
    return start;
  };

  const starts = (document.buffers ?? []).map(({ uri }: { uri?: string }, index: number) => {
    const bytes = uri && read(uri);
    check(
      bytes,
      `Its buffer ${uri ?? index} isn't beside it. Keep the .gltf and its files together.`,
    );
    return add(bytes);
  });
  const views = (document.bufferViews ??= []);
  for (const view of views) {
    view.byteOffset = (view.byteOffset ?? 0) + starts[view.buffer];
    view.buffer = 0;
  }

  const missing = new Set<string>();
  for (const image of document.images ?? []) {
    if (image.uri === undefined) continue;
    const name = image.uri.startsWith("data:")
      ? undefined
      : path.win32.basename(decodeURIComponent(image.uri)); // It takes both kinds of slash.
    const bytes = read(image.uri);
    const size = bytes && imageSize(bytes);
    delete image.uri;
    image.name ??= name && path.parse(name).name;
    if (bytes && size) {
      image.mimeType = `image/${size.format}`;
      image.bufferView =
        views.push({ buffer: 0, byteOffset: add(bytes), byteLength: bytes.length }) - 1;
      continue;
    }
    missing.add(name ?? image.name ?? "a picture");
    // One white pixel: the material keeps its own colour, and every index stays right.
    image.mimeType = "image/png";
    image.bufferView =
      views.push({ buffer: 0, byteOffset: add(white), byteLength: white.length }) - 1;
  }
  document.buffers = [{ byteLength: length }];
  return {
    bytes: writeGlb(document, Buffer.concat(chunks)),
    clips: [] as string[],
    missingTextures: [...missing].sort(),
    leftOut: [] as string[],
  };
}

const white = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==",
  "base64",
);
