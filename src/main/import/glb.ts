import fs from "node:fs";
import { writeGlb } from "../../shared/glb.ts";
import { maxModelBytes, requireWholeGlb } from "../glb-check.ts";

export function check(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new Error(reason);
}

export function readFile(file: string, limit: number) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd);
    check(
      stat.isFile() && stat.size <= limit,
      "Expected a regular file within the import size limit.",
    );
    const bytes = Buffer.alloc(stat.size);
    for (let at = 0; at < bytes.length;) {
      const n = fs.readSync(fd, bytes, at, bytes.length - at, null);
      check(n, "File was cut short.");
      at += n;
    }
    return bytes;
  } finally {
    fs.closeSync(fd);
  }
}

type Node = {
  name: string;
  children?: number[];
  mesh?: number;
  skin?: number;
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
};

/** Each accessor owns a tightly packed, four-byte aligned view. */
export class Glb {
  extensions = new Set<string>();
  nodes: Node[] = [];
  roots: number[] = [];
  meshes: object[] = [];
  materials: object[] = [];
  images: object[] = [];
  textures: object[] = [];
  samplers: object[] = [];
  skins: object[] = [];
  animations: object[] = [];
  private views: object[] = [];
  private accessors: object[] = [];
  private chunks: Uint8Array[] = [];
  private length = 0;

  view(bytes: Uint8Array, target?: number) {
    const offset = this.length;
    this.length += Math.ceil(bytes.byteLength / 4) * 4;
    check(
      this.length <= maxModelBytes && this.views.length < 100000,
      "The converted model is too large. Split it into smaller models.",
    );
    this.chunks.push(bytes);
    return (
      this.views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.byteLength, target }) - 1
    );
  }

  data(
    values: ArrayLike<number>,
    type: "SCALAR" | "VEC2" | "VEC3" | "VEC4" | "MAT4",
    kind: "position" | "attribute" | "joint" | "index" | "time" | "other" = "attribute",
  ) {
    const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type];
    const count = values.length / width;
    check(
      count > 0 && Number.isInteger(count) && values.length <= maxModelBytes / 2,
      "Invalid vertex or key count.",
    );
    const numbers =
      kind === "joint"
        ? new Uint16Array(values)
        : kind === "index"
          ? new Uint32Array(values)
          : new Float32Array(values);
    const min = Array<number>(width).fill(Infinity),
      max = min.map(() => -Infinity);
    for (let i = 0; i < numbers.length; i++) {
      const n = numbers[i],
        j = i % width;
      check(Number.isFinite(n), "A vertex or key is not a finite number.");
      min[j] = Math.min(min[j], n);
      max[j] = Math.max(max[j], n);
    }
    const bufferView = this.view(
      new Uint8Array(numbers.buffer),
      kind === "index"
        ? 34963
        : ["attribute", "position", "joint"].includes(kind)
          ? 34962
          : undefined,
    );
    return (
      this.accessors.push({
        type,
        count,
        componentType: kind === "joint" ? 5123 : kind === "index" ? 5125 : 5126,
        bufferView,
        ...(kind === "position" || kind === "time" ? { min, max } : {}),
      }) - 1
    );
  }

  finish() {
    check(this.meshes.length, "The model contains no meshes.");
    const { nodes, meshes, materials, images, textures, samplers, skins, animations } = this;
    const lists = Object.fromEntries(
      Object.entries({
        nodes,
        meshes,
        materials,
        images,
        textures,
        samplers,
        skins,
        animations,
      }).filter(([, list]) => list.length),
    );
    const document = {
      asset: { version: "2.0", generator: "CatKit" },
      scene: 0,
      scenes: [{ nodes: this.roots }],
      ...lists,
      ...(this.extensions.size
        ? { extensionsUsed: [...this.extensions], extensionsRequired: [...this.extensions] }
        : {}),
      buffers: [{ byteLength: this.length }],
      bufferViews: this.views,
      accessors: this.accessors,
    };
    const bin = Buffer.alloc(this.length);
    let at = 0;
    for (const chunk of this.chunks) {
      bin.set(chunk, at);
      at += Math.ceil(chunk.byteLength / 4) * 4;
    }
    const bytes = writeGlb(document, bin);
    check(
      bytes.length <= maxModelBytes,
      "The converted model is over 80 MB. Split it into smaller models.",
    );
    requireWholeGlb(bytes, "Converted model");
    return bytes;
  }
}
