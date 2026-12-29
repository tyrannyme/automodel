import path from "node:path";
import { Matrix4, Vector3 } from "three";
import { encodePng } from "../../../agent/lib/image-limits.ts";
import { Glb, check, readFile } from "./glb.ts";

// MagicaVoxel file format and scene extension, github.com/ephtracy/voxel-model.
function defaultColors() {
  const colors: number[] = [];
  for (let i = 0; i < 215; i++)
    colors.push(
      0xffffff - 51 * (Math.floor(i / 36) * 65536 + (Math.floor(i / 6) % 6) * 256 + (i % 6)),
    );
  for (const mask of [65536, 256, 1, 0x010101])
    for (const value of [238, 221, 187, 170, 136, 119, 85, 68, 34, 17]) colors.push(mask * value);
  return colors;
}

function transform(frame: Map<string, string>) {
  const r = Number(frame.get("_r") ?? 4),
    a = r & 3,
    b = (r >> 2) & 3;
  const t = (frame.get("_t") ?? "0 0 0").trim().split(/\s+/).map(Number);
  check(
    Number.isInteger(r) &&
      r >= 0 &&
      r < 128 &&
      a < 3 &&
      b < 3 &&
      a !== b &&
      t.length === 3 &&
      t.every((n) => Number.isInteger(n) && Math.abs(n) <= 2147483648),
    "Invalid voxel transform.",
  );
  const matrix = new Matrix4().makeScale(0, 0, 0).setPosition(t[0], t[1], t[2]);
  [a, b, 3 - a - b].forEach((column, row) => {
    matrix.elements[4 * column + row] = r & (16 << row) ? -1 : 1;
  });
  return matrix;
}

type Part = {
  hidden: boolean;
  children: number[];
  matrix?: Matrix4;
  layer?: number;
  model?: number;
};
function scene(bytes: Buffer) {
  const broken = "Damaged or truncated VOX chunk.";
  let at = 0,
    end = bytes.length,
    entries = 0;
  function take(n: number) {
    check(n >= 0 && at + n <= end, broken);
    at += n;
    return bytes.subarray(at - n, at);
  }
  const int = () => take(4).readInt32LE();
  function count() {
    const n = int();
    entries += n;
    check(n >= 0 && n * 4 <= end - at && entries <= 1000000, broken);
    return n;
  }
  const string = () => take(int()).toString();
  function dict() {
    const result = new Map<string, string>();
    for (let i = count(); i > 0; i--) result.set(string(), string());
    return result;
  }
  check(bytes.length >= 20 && take(4).toString() === "VOX ", "Not a MagicaVoxel .vox file.");
  int();
  check(take(4).toString() === "MAIN" && int() === 0 && int() === bytes.length - at, broken);
  const models: { size: number[]; cells: Buffer }[] = [],
    nodes = new Map<number, Part>(),
    hidden = new Set<number>();
  let colors = defaultColors(),
    size: number[] | undefined,
    pack: number | undefined;
  while (at < bytes.length) {
    check(++entries <= 1000000, broken);
    const type = take(4).toString(),
      length = int(),
      children = int();
    check(length >= 0 && children >= 0 && at + length + children <= bytes.length, broken);
    end = at + length;
    if (type === "SIZE") {
      check(!size, broken);
      size = [int(), int(), int()];
      check(
        size.every((n) => n > 0 && n <= 256),
        "Invalid voxel model size.",
      );
    } else if (type === "PACK") pack = int();
    else if (type === "XYZI") {
      check(size, broken);
      const cells = take(int() * 4);
      check(cells.length <= size[0] * size[1] * size[2] * 4, broken);
      models.push({ size, cells });
      size = undefined;
    } else if (type === "RGBA") {
      colors = Array.from({ length: 256 }, () => take(4).readUIntBE(0, 3));
    } else if (type === "LAYR") {
      const layer = int();
      if (dict().get("_hidden") === "1") hidden.add(layer);
      int();
    } else if (["nTRN", "nGRP", "nSHP"].includes(type)) {
      const id = int();
      check(!nodes.has(id) && nodes.size < 100000, broken);
      const part: Part = { hidden: dict().get("_hidden") === "1", children: [] };
      nodes.set(id, part);
      if (type === "nTRN") {
        part.children.push(int());
        int();
        part.layer = int();
        const frames = count();
        for (let i = 0; i < frames; i++) {
          const f = dict();
          if (!i) part.matrix = transform(f);
        }
      } else if (type === "nGRP") part.children = Array.from({ length: count() }, int);
      else {
        const frames = count();
        for (let i = 0; i < frames; i++) {
          const model = int();
          dict();
          if (!i) part.model = model;
        }
      }
    } else at = end;
    check(at === end, broken);
    at += children;
    end = bytes.length;
  }
  check(!size && models.length && (pack === undefined || pack === models.length), broken);
  return { nodes, hidden, models, colors };
}

// A sparse grid. Leave room on either side of the first voxel for all 1024 cells
// of an axis, and for a neighbour just beyond its boundary.
const step = [1, 4096, 4096 ** 2];
const key = (p: number[]) => p[0] + p[1] * step[1] + p[2] * step[2];
const xyz = (k: number) => step.map((s) => Math.floor(k / s) % 4096);
function place({ nodes, hidden, models, colors }: ReturnType<typeof scene>) {
  const grid = new Map<number, number>(),
    low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity];
  let offset: Vector3 | undefined,
    placed = 0;
  function add(model: number, matrix: Matrix4) {
    check(models[model], "Missing voxel model.");
    const { cells, size } = models[model];
    placed += cells.length / 4;
    check(placed <= 2000000, "Too many voxel instances.");
    const pivot = size.map((n) => Math.floor(n / 2) - 0.5);
    for (let i = 0; i < cells.length; i += 4) {
      const x = cells[i],
        y = cells[i + 1],
        z = cells[i + 2],
        color = cells[i + 3];
      check(
        x < size[0] && y < size[1] && z < size[2] && color,
        "Invalid voxel coordinate or colour.",
      );
      const p = new Vector3(x - pivot[0], y - pivot[1], z - pivot[2]).applyMatrix4(matrix).floor();
      offset ??= new Vector3(2048, 2048, 2048).sub(p);
      const point = p.add(offset).toArray();
      for (let j = 0; j < 3; j++) {
        low[j] = Math.min(low[j], point[j]);
        high[j] = Math.max(high[j], point[j]);
        check(high[j] - low[j] < 1024, "The grid spans over 1024 voxels on one axis.");
      }
      grid.set(key(point), colors[color - 1]);
      check(grid.size <= 600000, "The grid has over 600000 voxels.");
    }
  }
  const seen = new Set<number>();
  function walk(id: number, parent: Matrix4, depth: number) {
    const part = nodes.get(id);
    check(part && !seen.has(id) && depth < 256, "Invalid voxel hierarchy.");
    seen.add(id);
    if (part.hidden || hidden.has(part.layer ?? -1)) return;
    const world = part.matrix ? parent.clone().multiply(part.matrix) : parent;
    if (part.model !== undefined) add(part.model, world);
    for (const child of part.children) walk(child, world, depth + 1);
  }
  if (nodes.size) walk(0, new Matrix4(), 0);
  else models.forEach((_, i) => add(i, new Matrix4()));
  check(grid.size, "The visible models have no voxels.");
  return { grid, low, size: low.map((n, i) => high[i] - n + 1) };
}

// Greedy meshing (Mikola Lysenko, "Meshing in a Minecraft Game"). A second
// pass splits long edges at other rectangles' corners to avoid T-junctions.
function surface(grid: Map<number, number>, origin: number[], slots: Map<number, number>) {
  const corners = new Set<number>();
  const positions: number[] = [],
    normals: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const sorted = [...grid.keys()].sort((a, b) => a - b);
  for (const draw of [false, true])
    for (let axis = 0; axis < 3; axis++)
      for (const sign of [1, -1]) {
        const out = sign * step[axis],
          u = step[(axis + sign + 3) % 3],
          v = step[(axis - sign + 3) % 3];
        const used = new Set<number>();
        const normal = [0, 0, 0];
        normal[axis] = sign;
        for (const k of sorted) {
          if (used.has(k) || grid.has(k + out)) continue;
          const color = grid.get(k)!;
          const free = (i: number) => !used.has(i) && grid.get(i) === color && !grid.has(i + out);
          let w = 1,
            h = 1;
          while (free(k + u * w)) w++;
          rows: while (true) {
            for (let x = 0; x < w; x++) if (!free(k + v * h + u * x)) break rows;
            h++;
          }
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) used.add(k + v * y + u * x);
          const start = k + Math.max(out, 0);
          const rect = [start, start + u * w, start + u * w + v * h, start + v * h];
          if (!draw) {
            for (const p of rect) corners.add(p);
            check(corners.size < 1000000, "Too many exposed voxel corners.");
            continue;
          }
          const ring: number[] = [];
          for (const [i, delta] of [u, v, -u, -v].entries())
            for (let p = rect[i]; p !== rect[(i + 1) % 4]; p += delta)
              if (corners.has(p)) ring.push(p);
          const base = positions.length / 3;
          check(base < 560000, "Too many exposed voxel faces. Split the model.");
          for (const point of ring) {
            const [x, y, z] = xyz(point).map((n, i) => (n - origin[i]) / 16);
            positions.push(x, z, -y);
            normals.push(normal[0], normal[2], -normal[1]);
            uv.push((slots.get(color)! + 0.5) / 256, 0.5);
          }
          // Split on a diagonal, then fan each half along its two outside
          // edges. All vertices stay on the grid, even on a subdivided side.
          const half = (first: number, corner: number, end: number) => {
            const tip = base + ((corner + 1) % ring.length);
            for (let i = first; i < corner; i++) indices.push(base + i, base + i + 1, tip);
            for (let i = corner + 1; i < end; i++)
              indices.push(base + first, base + i, base + ((i + 1) % ring.length));
          };
          const opposite = ring.indexOf(rect[2]);
          half(0, ring.indexOf(rect[1]), opposite);
          half(opposite, ring.indexOf(rect[3]), ring.length);
        }
      }
  return { positions, normals, uv, indices };
}

export function importVox(file: string) {
  const { grid, low, size } = place(scene(readFile(file, 64 * 1024 * 1024)));
  const colors = [...new Set(grid.values())].sort((a, b) => a - b);
  const pixels = new Uint8Array(256 * 4);
  colors.forEach((c, i) => pixels.set([c >> 16, c >> 8, c, 255], 4 * i));
  const { positions, normals, uv, indices } = surface(
    grid,
    [low[0] + size[0] / 2, low[1] + size[1] / 2, low[2]],
    new Map(colors.map((c, i) => [c, i])),
  );
  const glb = new Glb(),
    name = path.parse(file).name || "Voxels";
  glb.images.push({
    name: "Voxel palette",
    mimeType: "image/png",
    bufferView: glb.view(encodePng(pixels, { width: 256, height: 1 })),
  });
  glb.samplers.push({ magFilter: 9728, minFilter: 9728, wrapS: 33071, wrapT: 33071 });
  glb.textures.push({ source: 0, sampler: 0 });
  glb.materials.push({
    name: "Voxel palette",
    pbrMetallicRoughness: {
      baseColorTexture: { index: 0 },
      metallicFactor: 0,
      roughnessFactor: 0.9,
    },
  });
  const attributes = {
    POSITION: glb.data(positions, "VEC3", "position"),
    NORMAL: glb.data(normals, "VEC3"),
    TEXCOORD_0: glb.data(uv, "VEC2"),
  };
  glb.meshes.push({
    name,
    primitives: [{ attributes, material: 0, indices: glb.data(indices, "SCALAR", "index") }],
  });
  glb.nodes.push({ name, mesh: 0 });
  glb.roots.push(0);
  return {
    bytes: glb.finish(),
    voxels: { count: grid.size, size, colors: colors.length },
    missingTextures: [],
    clips: [],
    leftOut: [],
  };
}
