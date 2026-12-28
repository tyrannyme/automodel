import fs from "node:fs";
import path from "node:path";
import { Worker } from "node:worker_threads";
import { currentInvocation } from "../../src/engine/context.ts";
import { blenderScript } from "../../src/main/blender.ts";
import { glbClips } from "../../src/shared/glb-clips.ts";
import type { GlbDocument } from "../../src/shared/glb-complexity.ts";
import { CatkitError } from "../../src/shared/errors.ts";
import { parseGlb } from "../../src/shared/glb.ts";
import type { BlenderGeometryReport, BlenderPaintView } from "./blender-job.ts";
import { madeByFlesh } from "./flesh-words.ts";
import type { CheckFacts, Finding } from "./model-checks.ts";

export interface FleshJob {
  model: Buffer;
  /** Without one it only measures. */
  view?: string;
  checks?: boolean;
  /** The moment to draw of the GLB's one clip. */
  seconds?: number | undefined;
  paintViews?: BlenderPaintView[] | undefined;
  /** Places the checks named, for close-ups of a model that Flesh made. */
  findings?: Finding[] | undefined;
}

interface Looked {
  facts?: CheckFacts;
  preview?: Uint8Array;
  paint?: Uint8Array;
  layout?: object;
  bounds?: { min: number[]; max: number[] };
  expressions?: NonNullable<BlenderGeometryReport["expressions"]>;
}

/** Longer than its slowest models take. Blender gets the job after that. */
const limitMs = 60_000;

/** So many at once: each uses one core and some hundred megabytes. */
const most = 2;
let working = 0;
const waiting: Array<() => void> = [];

/** Does one piece of work for Flesh when it is its turn. */
export async function fleshTurn<T>(work: () => Promise<T>, abortSignal?: AbortSignal): Promise<T> {
  if (working >= most) await new Promise<void>((resolve) => waiting.push(resolve));
  else working += 1;
  try {
    abortSignal?.throwIfAborted();
    return await work();
  } finally {
    // The next in line takes this place over.
    const next = waiting.shift();
    if (next) next();
    else working -= 1;
  }
}

/** The folder of Flesh, for what only Flesh can do. */
export function fleshFolder(): string {
  const folder = currentInvocation()?.flesh;
  const setIt =
    "It is at https://github.com/tyrannyme/flesh#install, and `catkit settings set flesh.folder FOLDER` says where it is. Only the user installs it and changes settings.";
  if (!folder)
    throw new CatkitError(
      "missing",
      "This is TypeScript for Flesh, and CatKit has no folder of Flesh to run it with.",
      setIt,
    );
  if (!fs.existsSync(path.join(folder, "src", "ts", "job.ts")))
    throw new CatkitError(
      "missing",
      `There is no Flesh in ${folder}, or it is too old to build models.`,
      setIt,
    );
  return fs.realpathSync(folder);
}

/**
 * Checks or draws a finished GLB with Flesh. Undefined when the setting is off or Flesh can't do
 * this one, which goes in the job's record: then it is Blender's.
 */
export async function lookWithFlesh(
  job: FleshJob,
  abortSignal?: AbortSignal,
): Promise<Looked | undefined> {
  const invocation = currentInvocation();
  const folder = invocation?.flesh;
  if (!folder) return undefined;
  const own = madeByFlesh(job.model);
  try {
    // Blender finds more places to look at up close, on any model it may take over.
    const given = { ...job, findings: own ? (job.findings ?? []) : undefined };
    return await fleshTurn(() => inWorker(folder, given, abortSignal), abortSignal);
  } catch (cause) {
    abortSignal?.throwIfAborted();
    const why = cause instanceof Error ? cause.message : String(cause);
    if (own)
      throw new CatkitError(
        "failed",
        `Flesh made this model and can't ${job.view ? "draw this view of it" : "measure it"}: ${why}.`,
        job.view &&
          `Use view: "review" for five sides, one side by itself, "contacts" for close-ups, or node for one part.`,
      );
    invocation.blenderInstead?.(`${job.view ?? "checks"}: ${why.slice(0, 300)}`);
    return undefined;
  }
}

function inWorker(folder: string, job: FleshJob, abortSignal?: AbortSignal): Promise<Looked> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(blenderScript("flesh_looks.ts"), {
      workerData: { folder, ...job },
      // A model that says something on the way must not write into an MCP client's pipe.
      stdout: true,
    });
    const end = (settle: () => void) => {
      clearTimeout(timer);
      abortSignal?.removeEventListener("abort", stop);
      void worker.terminate();
      settle();
    };
    const stop = () => end(() => reject(new Error("Cancelled.")));
    const timer = setTimeout(
      () => end(() => reject(new Error(`it took more than ${limitMs / 1000} s`))),
      limitMs,
    );
    abortSignal?.addEventListener("abort", stop, { once: true });
    worker.once("message", (looked: Looked) => end(() => resolve(looked)));
    worker.once("error", (error) => end(() => reject(error)));
    worker.once("exit", () => end(() => reject(new Error("it stopped without an answer"))));
  });
}

type Node = {
  name?: string;
  mesh?: number;
  scale?: number[];
  matrix?: number[];
  children?: number[];
  skin?: number;
};
type Document = GlbDocument & {
  scenes?: Array<{
    nodes?: number[];
    extras?: { catkit_clips?: string; catkit_skeleton?: string };
  }>;
  nodes?: Node[];
  animations?: Array<{
    samplers?: { input?: number }[];
    extras?: { loop?: boolean };
    channels?: { target: { node?: number } }[];
  }>;
  skins?: Array<{ joints?: number[] }>;
  images?: Array<{ name?: string }>;
};
interface SavedClip {
  loop?: boolean;
  keys?: Record<string, [number, { move?: number[] }][]>;
  expressions?: Record<string, unknown>;
}

interface SavedSkeleton {
  bones: Record<string, unknown>;
  meshes: string[];
  attach: Record<string, string>;
  standard?: string;
}

/** How far a clip moves the Root bone from its first key to its last, in metres. */
function rootTravel(clip: SavedClip): { rootTravel?: number[] } {
  const frames = clip.keys?.Root;
  if (!frames?.length) return {};
  const [first, last] = [frames[0]!, frames.at(-1)!].map(([, { move }]) => move ?? [0, 0, 0]);
  const travel = last!.map((value, axis) => value - first![axis]!);
  if (Math.hypot(...travel) <= 1e-4) return {};
  return { rootTravel: travel.map((value) => Math.round(value * 1e4) / 1e4) };
}

/**
 * The geometry report `run_catkit_job` writes, read from the GLB. A `moment` of a clip stands
 * still, so it lists no clips.
 */
export function fleshReport(
  model: Buffer,
  looked: Pick<Looked, "bounds" | "expressions">,
  moment = false,
): BlenderGeometryReport {
  const document = parseGlb(model).document as Document;
  const { nodes = [], meshes = [], materials = [], textures = [], images = [] } = document;
  const count = (index?: number) => document.accessors?.[index ?? -1]?.count ?? 0;
  const imageName = (index?: number) => {
    const source = textures[index ?? -1]?.source;
    return source === undefined ? [] : [images[source]?.name ?? `Image_${source}`];
  };
  const named = (index: number) => materials[index]?.name ?? `Material_${index}`;
  const used = new Set<number>();
  const objects = nodes.flatMap((node: Node) => {
    const mesh = meshes[node.mesh ?? -1];
    if (!mesh) return [];
    const primitives = mesh.primitives ?? [];
    const looks = [...new Set(primitives.flatMap(({ material }) => material ?? []))];
    for (const look of looks) used.add(look);
    const sets = Math.max(
      0,
      ...primitives.map(
        ({ attributes }) =>
          Object.keys(attributes ?? {}).filter((name) => name.startsWith("TEXCOORD_")).length,
      ),
    );
    const triangles = primitives.reduce((sum, primitive) => {
      const corners = count(primitive.indices ?? primitive.attributes?.POSITION);
      const mode = primitive.mode ?? 4;
      return sum + (mode === 4 ? Math.floor(corners / 3) : mode > 4 ? Math.max(0, corners - 2) : 0);
    }, 0);
    const scale = node.scale ?? [1, 1, 1];
    return {
      name: node.name ?? mesh.name ?? `Mesh_${node.mesh}`,
      vertices: primitives.reduce((sum, { attributes }) => sum + count(attributes?.POSITION), 0),
      triangles,
      polygons: triangles,
      uvLayers: Array.from({ length: sets }, (_, k) => (k ? `UVMap.00${k}` : "UVMap")),
      materials: looks.map(named),
      // Blender's Z is the file's Y.
      scale: [scale[0]!, scale[2]!, scale[1]!],
      negativeScale: scale.reduce((product, axis) => product * axis, 1) < 0,
    };
  });
  const { min = [0, 0, 0], max = [0, 0, 0] } = looked.bounds ?? {};
  const extras = document.scenes?.[document.scene ?? 0]?.extras;
  const saved = (moment ? {} : JSON.parse(extras?.catkit_clips ?? "{}")) as Record<
    string,
    SavedClip
  >;
  const skeleton = JSON.parse(extras?.catkit_skeleton ?? "null") as SavedSkeleton | null;
  const clips = moment ? [] : glbClips(model);
  const seconds = (index: number) => {
    const last = (document.animations?.[index]?.samplers ?? []).map(
      ({ input }) => document.accessors?.[input ?? -1]?.max?.[0] ?? 0,
    );
    return Math.round(Math.max(0, ...last) * 1e4) / 1e4;
  };
  const own: NonNullable<BlenderGeometryReport["clips"]> = Object.entries(saved).map(
    ([name, clip]) => ({
      name,
      loop: clip.loop === true,
      seconds: seconds(clips.findIndex((exported) => exported.name === name)),
      parts: Object.keys(clip.keys ?? {}).sort(),
      ...(clip.expressions &&
        Object.keys(clip.expressions).length && {
          expressions: Object.keys(clip.expressions).sort(),
        }),
      ...rootTravel(clip),
    }),
  );
  const parent = new Map(nodes.flatMap((node, at) => (node.children ?? []).map((c) => [c, at])));
  const joints = new Set((document.skins ?? []).flatMap((skin) => skin.joints ?? []));
  const rigOf = (at?: number): string => {
    let top = at;
    while (top !== undefined && joints.has(top) && parent.has(top)) top = parent.get(top);
    return nodes[top ?? -1]?.name ?? "Armature";
  };
  const ours = madeByFlesh(model);
  const byFlesh = ours && !moment;
  const others = clips.flatMap(({ name }, index) => {
    if (Object.hasOwn(saved, name)) return [];
    const animation = document.animations?.[index];
    if (byFlesh) {
      const moved = (animation?.channels ?? []).flatMap(
        ({ target }) => nodes[target.node ?? -1]?.name ?? [],
      );
      own.push({
        name,
        loop: animation?.extras?.loop === true,
        seconds: seconds(index),
        parts: [...new Set(moved)].sort(),
      });
      return [];
    }
    const joint = animation?.channels?.find(({ target }) => joints.has(target.node ?? -1));
    if (!joint) return [];
    return [
      {
        name,
        loop: animation?.extras?.loop ?? null,
        seconds: seconds(index),
        rig: rigOf(joint.target.node),
      },
    ];
  });
  // Blender lists its actions by name.
  others.sort((a, b) => (a.name < b.name ? -1 : 1));
  const expressions = looked.expressions ?? [];
  return {
    coordinateSystem: ours
      ? "Metres with Z up, as CatKit measures every model: [x, y, z] in the script is [x, -z, y] here, and height is size[2]."
      : "Blender world space, meters: bounds [X,Y,Z], height=size[2], ground=Z0. GLB export converts Z-up to Y-up automatically.",
    meshCount: objects.length,
    vertices: objects.reduce((sum, object) => sum + object.vertices, 0),
    triangles: objects.reduce((sum, object) => sum + object.triangles, 0),
    bounds: { min, max, size: max.map((value, axis) => value - min[axis]!) },
    objects,
    materials: [...used].map((index) => {
      const material = materials[index]!;
      const pbr = material.pbrMetallicRoughness;
      const pages = [
        pbr?.baseColorTexture,
        pbr?.metallicRoughnessTexture,
        material.normalTexture,
        material.emissiveTexture,
        material.occlusionTexture,
      ];
      return {
        name: named(index),
        usesNodes: true,
        nodeTypes: [],
        images: [...new Set(pages.flatMap((page) => imageName(page?.index)))].sort(),
      };
    }),
    clips: own,
    ...(others.length && { rigClips: others }),
    ...(expressions.length && { expressions }),
    ...(skeleton && {
      skeleton: {
        bones: Object.keys(skeleton.bones).length,
        meshes: skeleton.meshes,
        attached: skeleton.attach,
        ...(skeleton.standard && { standard: skeleton.standard }),
      },
    }),
    warnings: expressions.flatMap(({ name, vertices }) =>
      vertices === 0
        ? [`Expression ${name} moves nothing: its shape is the rest shape.`]
        : vertices < 12
          ? [
              `Expression ${name} moves only ${vertices} vertices, too few to bend paint or a lid cleanly. ${byFlesh ? "Give the shape more points there with `.subdivide` before its `.morph`." : "Add some there with catkit_add_vertices before adding the expression."}`,
            ]
          : [],
    ),
  };
}
