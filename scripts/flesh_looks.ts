/**
 * Measures and draws one finished GLB with Flesh, in a worker that ends with the job. Flesh is a
 * folder with `flesh.wasm` and `src/ts`, loaded here so that CatKit starts and works without it.
 * Places in and out are in metres with Z up, as Blender's are; Flesh has Y up.
 */
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parentPort, workerData } from "node:worker_threads";

type Point = [number, number, number];
type Pixels = { width: number; height: number; rgb: Uint8Array };
type Camera = { at: Point; to: Point; wide: number };
type Layer = { id: number; width: number; data: Float64Array };
type Shape = {
  bounds: { low: Point; high: Point };
  mesh: { co: Float64Array; corners: Int32Array; layers: Layer[] };
};
type Part = { name: string; shape?: Shape; skeleton?: string; parts: Part[] };
type Stance = { clip?: number; at?: number; morph?: string };
type Place = { kind: string; parts: string[]; at: Point; size?: number; finding?: string };
type Spot = { location: Point; camera: Point; [key: string]: unknown };

const { folder, model, view, checks, seconds, paintViews, findings } = workerData as {
  folder: string;
  model: Uint8Array;
  /** Without one it only measures. */
  view?: string;
  checks?: boolean;
  /** The moment to draw of the GLB's one clip. */
  seconds?: number;
  paintViews?: Array<Spot & { label: string }>;
  /** Places the checks named, on a model that Flesh made: contacts shows these first. */
  findings?: Place[];
};

/** A thing Flesh can't do. Any error makes Blender do the job instead. */
class Unable extends Error {}

const load = (name: string) =>
  import(pathToFileURL(path.join(folder, "src", "ts", `${name}.ts`)).href);
const { open, read, morphs } = (await load("read")) as {
  open(file: Uint8Array, stance?: Stance): { parts: Part[]; skeletons: Bones[] };
  read(file: Uint8Array, stance?: Stance): Part[];
  morphs(file: Uint8Array): {
    name: string;
    meshes: string[];
    vertices: number;
    reach: number;
    points: Point[];
    facing: Point;
  }[];
};
type Bones = { name: string; bones: string[] };

const document = json(model);

function json(file: Uint8Array): any {
  const size = new DataView(file.buffer, file.byteOffset).getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(file.subarray(20, 20 + size)));
}

/** Refuses what Flesh would show or measure wrong. */
function mustRead() {
  const known = ["KHR_materials_emissive_strength", "KHR_texture_transform", "KHR_materials_unlit"];
  const needed = (document.extensionsRequired ?? []).find((name: string) => !known.includes(name));
  if (needed) throw new Unable(`it needs ${needed}`);
  for (const material of document.materials ?? []) {
    const pbr = material.pbrMetallicRoughness ?? {};
    const all = [
      pbr.baseColorTexture,
      ...(view
        ? [pbr.metallicRoughnessTexture, material.normalTexture, material.emissiveTexture]
        : []),
    ].filter(Boolean);
    for (const { index, extensions } of all) {
      const texture = document.textures[index];
      const image = document.images[texture.source];
      if (!image || image.bufferView === undefined || image.mimeType !== "image/png")
        throw new Unable(
          `it has a ${image?.mimeType ?? "texture"} that is not a PNG inside the file`,
        );
      const moved = extensions?.KHR_texture_transform;
      if (moved && Object.keys(moved).some((key) => key !== "texCoord"))
        throw new Unable("a texture is moved or scaled on its material");
    }
  }
}

/** Every part with a shape, beside the parts above it. */
function shaped(parts: Part[], above: Part[] = []): { part: Part; shape: Shape; above: Part[] }[] {
  return parts.flatMap((part) => [
    ...(part.shape ? [{ part, shape: part.shape, above }] : []),
    ...shaped(part.parts, [...above, part]),
  ]);
}

function boxOf(boxes: { low: Point; high: Point }[]): { low: Point; high: Point } {
  const far = (end: "low" | "high", pick: (...x: number[]) => number) =>
    [0, 1, 2].map((axis) => pick(...boxes.map((box) => box[end][axis]!))) as Point;
  return { low: far("low", Math.min), high: far("high", Math.max) };
}

const up = ([x, y, z]: Point): Point => [x, -z, y];
const down = ([x, y, z]: Point): Point => [x, z, -y];
const add = (a: Point, b: Point, much = 1) => a.map((x, k) => x + b[k]! * much) as Point;
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Point, b: Point): Point => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Point) => add([0, 0, 0], a, 1 / (Math.hypot(...a) || 1));

/** Towards the camera, as `directions` in `blender_inspect.py`. */
const directions: Record<string, Point> = {
  perspective: [1.2, -1.6, 1],
  low: [0.8, -1.3, -1.1],
  front: [0, -1, 0],
  side: [1, 0, 0],
  back: [0, 1, 0],
  left: [-1, 0, 0],
  top: [0, 0, 1],
  bottom: [0, 0, -1],
};
/** How wide its 50 and 35 mm lenses see, as a share of the distance. */
const lens = 36 / 50;
const closeLens = 36 / 35;

async function look(name: string) {
  const { picture } = (await load("picture")) as {
    picture(parts: Part[], options: object): Pixels;
  };
  const { png, unpng } = (await load("png")) as {
    png(pixels: Pixels): Uint8Array;
    unpng(file: Uint8Array): { width: number; height: number; rgba: Uint8Array };
  };
  for (const material of document.materials ?? []) {
    const colour = material.pbrMetallicRoughness?.baseColorTexture;
    if (!colour || !["MASK", "BLEND"].includes(material.alphaMode)) continue;
    if (material.alphaMode === "MASK" && (material.alphaCutoff ?? 0.5) === 0.5) continue;
    const image = document.images[document.textures[colour.index].source];
    const { byteOffset = 0, byteLength } = document.bufferViews[image.bufferView];
    const start = 28 + new DataView(model.buffer, model.byteOffset).getUint32(12, true);
    const { rgba } = unpng(model.subarray(start + byteOffset, start + byteOffset + byteLength));
    if (rgba.some((value, at) => at % 4 === 3 && value < 255))
      throw new Unable(
        material.alphaMode === "MASK"
          ? "a surface is cut out at another share than half"
          : "a surface blends into what is behind it by a picture",
      );
  }
  const stance: Stance =
    seconds === undefined || !document.animations?.length ? {} : { clip: 0, at: seconds };
  const parts = read(model, stance);
  const solid = shaped(parts);
  if (!solid.length) throw new Error("The selected GLB has no mesh to inspect.");
  const { low, high } = boxOf(solid.map(({ shape }) => shape.bounds));
  const centre = add(low, high).map((x) => x / 2) as Point;
  const corners = solid.flatMap(({ shape: { bounds } }) =>
    [0, 1, 2, 3, 4, 5, 6, 7].map(
      (k) => [0, 1, 2].map((axis) => bounds[k & (1 << axis) ? "high" : "low"][axis]!) as Point,
    ),
  );
  const radius = Math.max(...corners.map((corner) => Math.hypot(...add(corner, centre, -1))));
  if (!(radius > 0) || !Number.isFinite(radius))
    throw new Error("The selected GLB has invalid or zero-size bounds.");

  const draw = (cameras: Camera[], size: number, of = parts) =>
    // The backdrop and the missing backs are those of `render_inspection`.
    picture(of, { size, cameras, ground: "#666666", bare: true, sides: true });
  /** Without perspective: from so far away that it doesn't show. */
  const flat = (from: Point, to: Point, scale: number): Camera => {
    const far = radius * 60;
    return { at: add(to, unit(from), far), to, wide: scale / far };
  };
  /** Where a camera that looks from `from` sees every box corner, with a tenth to spare. */
  const fitted = (from: Point): Camera => {
    const z = unit(add([0, 0, 0], from, -1));
    const x = unit(cross(z, [0, 1, 0]));
    const y = cross(x, z);
    const half = lens / 2 / 1.1;
    const side = (axis: Point) => {
      const reach = (sign: number) =>
        Math.max(...corners.map((p) => sign * dot(p, axis) - half * dot(p, z)));
      return { off: (reach(1) - reach(-1)) / 2, back: -(reach(1) + reach(-1)) / 2 / half };
    };
    const [across, along] = [side(x), side(y)];
    const at = [0, 1, 2].map(
      (k) => x[k]! * across.off + y[k]! * along.off + z[k]! * Math.min(across.back, along.back),
    ) as Point;
    return { at, to: add(at, z, radius), wide: lens };
  };
  const angle = (of: string): Camera => {
    const from = down(directions[of]!);
    if (of === "perspective") return fitted(from);
    if (of === "low") return { at: add(centre, unit(from), radius * 2.4), to: centre, wide: lens };
    return flat(from, centre, radius * 2.3);
  };
  const near = ({ camera, location }: Spot): Camera => ({
    at: down(camera),
    to: down(location),
    wide: closeLens,
  });

  /** How far from `at` towards `way` the first surface is, past `skip`: what lies at `at` itself. */
  const reach = (at: Point, way: Point, far: number, skip = far * 0.04): number => {
    let first = far;
    const [x, y, z] = way;
    for (const { shape } of solid) {
      const { co, corners: of } = shape.mesh;
      // Möller and Trumbore's test, in plain numbers: this runs millions of times.
      for (let k = 0; k < of.length; k += 3) {
        const p = of[k]! * 3;
        const q = of[k + 1]! * 3;
        const r = of[k + 2]! * 3;
        const ax = at[0] - co[p]!;
        const ay = at[1] - co[p + 1]!;
        const az = at[2] - co[p + 2]!;
        const bx = co[q]! - co[p]!;
        const by = co[q + 1]! - co[p + 1]!;
        const bz = co[q + 2]! - co[p + 2]!;
        const cx = co[r]! - co[p]!;
        const cy = co[r + 1]! - co[p + 1]!;
        const cz = co[r + 2]! - co[p + 2]!;
        const nx = y * cz - z * cy;
        const ny = z * cx - x * cz;
        const nz = x * cy - y * cx;
        const turned = bx * nx + by * ny + bz * nz;
        if (Math.abs(turned) < 1e-15) continue;
        const u = (ax * nx + ay * ny + az * nz) / turned;
        if (u < 0 || u > 1) continue;
        const mx = ay * bz - az * by;
        const my = az * bx - ax * bz;
        const mz = ax * by - ay * bx;
        const v = (x * mx + y * my + z * mz) / turned;
        if (v < 0 || u + v > 1) continue;
        const hit = (cx * mx + cy * my + cz * mz) / turned;
        if (hit > skip && hit < first) first = hit;
      }
    }
    return first;
  };
  /**
   * A camera that sees this place, as near as its piece is small, or as freely as there is one.
   * From `outside` if it can: a hollow shows its walls in the dark, and nobody else looks there.
   */
  const clearest = (place: Point, size: number): { camera: Point; outside: boolean } => {
    const at = down(place);
    const out = [at[0] - centre[0], 0, at[2] - centre[2]] as Point;
    const outward = Math.hypot(...out) > 1e-6 ? unit(out) : ([0, 0, 1] as Point);
    const piece = Math.max(radius * 0.02, Math.min(size || radius * 0.1, radius * 0.25));
    let best = { free: -1, camera: place, outside: false };
    // Two looks: at the place itself, then past whatever stands close in front of it.
    for (const distance of [piece * 1.6, piece * 0.6])
      for (const rise of [0.35, -0.5, 2])
        for (const turn of [0, 0.8, -0.8, 1.6, -1.6, Math.PI]) {
          const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
          const way = unit([
            outward[0] * cos + outward[2] * sin,
            rise,
            outward[2] * cos - outward[0] * sin,
          ]);
          const free = reach(at, way, distance) / distance;
          if (free <= best.free && free < 1) continue;
          const camera = add(at, way, distance);
          const outside = free >= 1 && reach(camera, way, radius * 3, 0) >= radius * 3;
          if (outside) return { camera: up(camera), outside };
          if (free > best.free) best = { free, camera: up(camera), outside };
        }
    return best;
  };

  /** Nine of the places: what the checks named, then those that show from outside, then the rest. */
  const visible = (places: Place[]) => {
    const shows: { place: Place; camera: Point }[] = [];
    const hidden: typeof shows = [];
    for (const place of places) {
      if (shows.length === 9) break;
      const { camera, outside } = clearest(place.at, place.size ?? 0);
      (outside || place.finding ? shows : hidden).push({ place, camera });
    }
    return [...shows, ...hidden].slice(0, 9);
  };

  const shown = {
    bounds: {
      min: [low[0], -high[2], low[1]] as Point,
      max: [high[0], -low[2], high[1]] as Point,
    },
    expressions: morphs(model).map(({ name, meshes, vertices, reach }) => ({
      name,
      meshes,
      vertices,
      reach: Math.round(reach * 1e4) / 1e4,
    })),
  };
  const paint = paintViews?.length
    ? { paint: png(tiled(split(draw(paintViews.map(near), 384), paintViews.length), 3)) }
    : {};
  if (name === "review") {
    const [perspective, ...others] = split(
      draw(["perspective", "front", "side", "back", "low"].map(angle), 512),
      5,
    );
    const sheet = tiled([perspective!, ...others, thumbnail(perspective!)], 3);
    return { ...shown, preview: png(sheet), ...paint };
  }
  if (name === "portrait") {
    const { spots, scale, atlas } = portrait(stance, { low, high });
    const drawn = split(
      draw(
        spots.map(({ camera, location }) =>
          flat(add(down(camera), down(location), -1), down(location), scale),
        ),
        512,
      ),
      3,
    );
    const page = atlas && magnified(atlas.png, 512, unpng);
    const all = page ? [...spots, { kind: "atlas", parts: [atlas.name] }] : spots;
    const columns = page ? 2 : 3;
    return {
      ...shown,
      preview: png(tiled(page ? [...drawn, page] : drawn, columns)),
      layout: laidOut(all, 512, columns),
    };
  }
  if (name === "expressions") {
    const moving = morphs(model)
      .filter(({ vertices }) => vertices)
      .slice(0, 8);
    if (moving.length) {
      const points = moving.flatMap((morph) => morph.points);
      const box = { low: [...points[0]!] as Point, high: [...points[0]!] as Point };
      for (const point of points)
        for (const axis of [0, 1, 2]) {
          box.low[axis] = Math.min(box.low[axis]!, point[axis]!);
          box.high[axis] = Math.max(box.high[axis]!, point[axis]!);
        }
      const to = add(box.low, box.high).map((x) => x / 2) as Point;
      const facing = moving.reduce((sum, morph) => add(sum, morph.facing), [0, 0, 0] as Point);
      const from = Math.hypot(...facing) > 1e-6 ? unit(facing) : ([0, 0, 1] as Point);
      const distance = Math.max(...add(box.high, box.low, -1), 0.02) * 1.55;
      const at = add(to, unit(add(from, [0, 0.12, 0])), distance);
      const spots = ["rest", ...moving.map((morph) => morph.name)].map((of) => ({
        kind: "expression",
        parts: [of],
        location: up(to),
        camera: up(at),
      }));
      // No morph has an empty name, so at rest all of them are off.
      const drawn = spots.map((spot, k) =>
        draw([near(spot)], 512, read(model, { morph: k ? spot.parts[0]! : "" })),
      );
      return { ...shown, preview: png(tiled(drawn, 3)), layout: laidOut(spots, 512, 3) };
    }
    return {
      ...shown,
      preview: png(draw([angle("perspective")], 768)),
      layout: { panels: [] },
    };
  }
  if (name === "contacts" && findings) {
    const places = await worthALook(findings);
    if (!places.length)
      return {
        ...shown,
        preview: png(draw([angle("perspective")], 768)),
        layout: { panels: [] },
      };
    const spots = visible(places).map(({ place: { kind, parts, finding, at }, camera }) => ({
      kind,
      parts,
      ...(finding && { finding }),
      location: at,
      camera,
    }));
    const drawn = split(draw(spots.map(near), 512), spots.length);
    return { ...shown, preview: png(tiled(drawn, 3)), layout: laidOut(spots, 512, 3) };
  }
  if (!directions[name]) throw new Unable(`it doesn't draw the ${name} view`);
  return { ...shown, preview: png(draw([angle(name)], 768)), ...paint };
}

/** What the checks named, then where parts leave a slit and where they cross, the largest first. */
async function worthALook(findings: Place[]): Promise<Place[]> {
  const { facts } = (await load("facts")) as {
    facts(file: Uint8Array): {
      gaps?: { parts: string[]; at?: Point }[];
      pairs?: { parts: string[]; crossing: boolean; at?: Point; size?: number }[];
    };
  };
  const { gaps = [], pairs = [] } = facts(model);
  const crossings = pairs
    .filter(({ crossing }) => crossing)
    .sort((a, b) => (b.size ?? 0) - (a.size ?? 0));
  const seen = new Set(findings.map(({ parts }) => [...parts].sort().join("\n")));
  const others = [
    ...gaps.map((gap) => ({ kind: "gap", ...gap })),
    ...crossings.map(({ parts, at, size }) => ({
      kind: "crossing",
      parts,
      at,
      ...(size !== undefined && { size }),
    })),
  ].flatMap(({ at, ...place }) => {
    const key = [...place.parts].sort().join("\n");
    if (!at || seen.has(key)) return [];
    seen.add(key);
    return [{ ...place, at }];
  });
  // More than are shown, as some may be out of sight, and not all, as each takes a while to look for.
  return [...findings, ...others].slice(0, 24);
}

/** The pictures of one row, each by itself. */
function split(row: Pixels, count: number): Pixels[] {
  const size = row.height;
  return Array.from({ length: count }, (_, k) => {
    const rgb = new Uint8Array(size * size * 3);
    for (let y = 0; y < size; y += 1) {
      const from = (y * row.width + k * size) * 3;
      rgb.set(row.rgb.subarray(from, from + size * 3), y * size * 3);
    }
    return { width: size, height: size, rgb };
  });
}

/** Square pictures left to right, top to bottom, on a dark sheet. */
function tiled(pictures: Pixels[], most: number): Pixels {
  const size = pictures[0]!.width;
  const columns = Math.min(most, pictures.length);
  const [width, height] = [size * columns, size * Math.ceil(pictures.length / columns)];
  const rgb = new Uint8Array(width * height * 3).fill(20);
  for (const [k, { rgb: from }] of pictures.entries())
    for (let y = 0; y < size; y += 1)
      rgb.set(
        from.subarray(y * size * 3, (y + 1) * size * 3),
        ((Math.floor(k / columns) * size + y) * width + (k % columns) * size) * 3,
      );
  return { width, height, rgb };
}

/** Every fourth pixel, in the middle of a dark square, to show what a small silhouette loses. */
function thumbnail({ rgb: from }: Pixels): Pixels {
  const rgb = new Uint8Array(512 * 512 * 3).fill(20);
  for (let y = 0; y < 128; y += 1)
    for (let x = 0; x < 128; x += 1) {
      const pixel = (y * 4 * 512 + x * 4) * 3;
      rgb.set(from.subarray(pixel, pixel + 3), ((y + 192) * 512 + x + 192) * 3);
    }
  return { width: 512, height: 512, rgb };
}

function laidOut(spots: object[], size: number, most: number) {
  const columns = Math.min(most, spots.length);
  return {
    coordinateOrigin: "top-left",
    imageSize: { width: size * columns, height: size * Math.ceil(spots.length / columns) },
    panels: spots.map((spot, k) => ({
      x: (k % columns) * size,
      y: Math.floor(k / columns) * size,
      width: size,
      height: size,
      ...spot,
    })),
  };
}

/** As `portrait_frame` in `blender_inspect.py` finds and frames the head. */
function portrait(stance: Stance, whole: { low: Point; high: Point }) {
  const head = /(?:^|[ ._:/-]|mixamorig)head(?:\.\d+)?$/i;
  const { parts, skeletons } = open(model, stance);
  const still = shaped(read(model, stance));
  const nodes: any[] = document.nodes ?? [];
  const meshOf = (name: string) =>
    document.meshes?.[nodes.find((node) => node.name === name)?.mesh]?.name ?? "";
  const joints = new Set<string>(skeletons.flatMap(({ bones }) => bones));
  const boxes: { low: Point; high: Point }[] = [];
  const used = new Set<any>();
  for (const [index, { part, shape, above }] of shaped(parts).entries()) {
    const bones = skeletons.find(({ name }) => name === part.skeleton)?.bones ?? [];
    const heads = bones.flatMap((bone, k) => (head.test(bone) ? [k] : []));
    const weights = shape.mesh.layers.find(({ id }) => id === 8);
    let box: { low: Point; high: Point } | undefined;
    if (heads.length && weights) {
      const { co } = shape.mesh;
      for (let v = 0; v < co.length / 3; v += 1) {
        if (!heads.some((bone) => weights.data[v * weights.width + bone]! >= 0.45)) continue;
        const point = [co[v * 3]!, co[v * 3 + 1]!, co[v * 3 + 2]!] as Point;
        box = boxOf([...(box ? [box] : []), { low: point, high: point }]);
      }
    } else if (
      head.test(part.name) ||
      head.test(meshOf(part.name)) ||
      (joints.has(above.at(-1)?.name ?? "") && head.test(above.at(-1)!.name))
    )
      box = still[index]!.shape.bounds;
    if (!box) continue;
    boxes.push(box);
    for (const primitive of document.meshes[nodes.find((n) => n.name === part.name)?.mesh]
      ?.primitives ?? [])
      used.add(document.materials?.[primitive.material]);
  }
  let { low, high } = whole;
  if (boxes.length) ({ low, high } = boxOf(boxes));
  else {
    const [wide, tall, deep] = add(high, low, -1);
    if (tall! > 1.5 * deep! && wide! < 1.25 * tall!) {
      const middle = add(low, high).map((x) => x / 2) as Point;
      low = [middle[0] - 0.2 * tall!, high[1] - 0.38 * tall!, middle[2] - 0.2 * tall!];
      high = [middle[0] + 0.2 * tall!, high[1], middle[2] + 0.2 * tall!];
    }
    for (const material of document.materials ?? []) used.add(material);
  }
  const size = add(high, low, -1);
  const location = up([
    (low[0] + high[0]) / 2,
    (low[1] + high[1]) / 2 - size[1] * 0.06,
    (low[2] + high[2]) / 2,
  ]);
  const distance = Math.hypot(...add(whole.high, whole.low, -1)) * 1.5;
  const spots = (
    [
      [0, "front"],
      [-1, "left three-quarter"],
      [1, "right three-quarter"],
    ] as const
  ).map(([side, label]) => ({
    kind: "portrait",
    parts: [label],
    location,
    camera: add(location, unit([side, -1, 0]), distance),
  }));
  // One small colour page is shown beside the head; between several it would be a guess.
  const pages = new Set<number>(
    [...used].flatMap((material) => {
      const colour = material?.pbrMetallicRoughness?.baseColorTexture;
      return colour ? [document.textures[colour.index].source as number] : [];
    }),
  );
  const [page] = pages;
  const image = pages.size === 1 ? document.images[page!] : undefined;
  let atlas: { name: string; png: Uint8Array } | undefined;
  if (image) {
    const { byteOffset = 0, byteLength } = document.bufferViews[image.bufferView];
    const start = 28 + new DataView(model.buffer, model.byteOffset).getUint32(12, true);
    atlas = {
      name: image.name ?? `Image_${page}`,
      png: model.subarray(start + byteOffset, start + byteOffset + byteLength),
    };
  }
  return { spots, scale: Math.max(size[1] * 1.52, size[0] * 1.4, size[2] * 1.35), atlas };
}

/** A picture up to 512 pixels wide as large as the tile, with hard pixels. */
function magnified(
  file: Uint8Array,
  tile: number,
  unpng: (file: Uint8Array) => { width: number; height: number; rgba: Uint8Array },
): Pixels | undefined {
  const { width, height, rgba } = unpng(file);
  if (Math.max(width, height) > 512) return undefined;
  const scale = tile / Math.max(width, height);
  const [w, h] = [width, height].map((x) => Math.max(1, Math.round(x * scale))) as [number, number];
  const [left, top] = [(tile - w) >> 1, (tile - h) >> 1];
  const rgb = new Uint8Array(tile * tile * 3).fill(20);
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) {
      const from = (Math.floor((y * height) / h) * width + Math.floor((x * width) / w)) * 4;
      rgb.set(rgba.subarray(from, from + 3), ((top + y) * tile + left + x) * 3);
    }
  return { width: tile, height: tile, rgb };
}

mustRead();

const facts = checks
  ? ((await load("facts")) as { facts(file: Uint8Array): object }).facts(model)
  : undefined;
parentPort!.postMessage({ ...(facts && { facts }), ...(view && (await look(view))) });
