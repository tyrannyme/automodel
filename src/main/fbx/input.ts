import { accessorView, type GlbDocument } from "../../shared/glb-complexity.ts";
import { parseGlb } from "../../shared/glb.ts";

type Node = NonNullable<GlbDocument["nodes"]>[number] & { weights?: number[] };
export type Primitive = {
  attributes: Record<string, number>;
  indices?: number;
  material?: number;
  mode?: number;
  targets?: Record<string, number>[];
};
export type TextureInfo = {
  index: number;
  texCoord?: number;
  extensions?: {
    KHR_texture_transform?: {
      texCoord?: number;
      scale?: number[];
      rotation?: number;
      offset?: number[];
    };
  };
};
export type Material = {
  name?: string;
  alphaMode?: string;
  emissiveFactor?: number[];
  normalTexture?: TextureInfo;
  occlusionTexture?: TextureInfo;
  emissiveTexture?: TextureInfo;
  pbrMetallicRoughness?: {
    baseColorFactor?: number[];
    baseColorTexture?: TextureInfo;
    metallicRoughnessTexture?: TextureInfo;
    roughnessFactor?: number;
    metallicFactor?: number;
  };
  extensions?: Record<string, Record<string, unknown>>;
};
type Sparse = {
  count: number;
  indices: { bufferView: number; byteOffset?: number; componentType: number };
  values: { bufferView: number; byteOffset?: number };
};
type Model = Omit<GlbDocument, "nodes" | "meshes" | "materials" | "skins" | "textures"> & {
  nodes: Node[];
  meshes: {
    name?: string;
    primitives: Primitive[];
    weights?: number[];
    extras?: { targetNames?: string[] };
  }[];
  skins?: { name?: string; joints: number[]; inverseBindMatrices?: number }[];
  materials?: Material[];
  textures?: {
    source?: number;
    sampler?: number;
    extensions?: Record<string, { source: number }>;
  }[];
  samplers?: { wrapS?: number; wrapT?: number }[];
  buffers?: { uri?: string }[];
  animations?: {
    name?: string;
    extras?: { loop?: boolean };
    channels: { sampler: number; target: { node: number; path: string } }[];
    samplers: { input: number; output: number; interpolation?: string }[];
  }[];
  extensionsRequired?: string[];
};

export function embedded(uri: string) {
  if (!/^data:[^,]*;base64,/.test(uri)) throw new Error("Embed the buffer or texture in the GLB.");
  return Buffer.from(uri.slice(uri.indexOf(",") + 1), "base64");
}

export class Input {
  model: Model;
  buffers: Uint8Array[];
  constructor(bytes: Uint8Array) {
    const { document, binary } = parseGlb(bytes);
    this.model = document as Model;
    this.buffers = (this.model.buffers ?? [{}]).map(({ uri }) =>
      uri ? embedded(uri) : (binary ?? new Uint8Array()),
    );
    for (const extension of this.model.extensionsRequired ?? []) {
      if (
        !/^(KHR_(mesh_quantization|materials_.*|texture_transform|lights_punctual)|EXT_texture_webp|OMI_physics_.*)$/.test(
          extension,
        )
      )
        throw new Error(`This GLB requires ${extension}. Export a GLB without that extension.`);
    }
  }
  view(index: number) {
    const view = this.model.bufferViews?.[index];
    if (!view) throw new Error(`Missing buffer view ${index}.`);
    const data = this.buffers[view.buffer ?? 0];
    const start = view.byteOffset ?? 0,
      end = start + (view.byteLength ?? 0);
    if (!data || start < 0 || end > data.length || end <= start)
      throw new Error(`Incomplete buffer view ${index}.`);
    return data.subarray(start, end);
  }
  // A sparse accessor replaces whole rows, possibly in an all-zero base.
  read(index: number, width: number, count?: number) {
    const a = this.model.accessors?.[index];
    const length = a?.count;
    if (
      !a ||
      !length ||
      length < 1 ||
      !Number.isSafeInteger(length) ||
      length * width > 100_000_000 ||
      (count !== undefined && length !== count) ||
      a.type !==
        ({ 1: "SCALAR", 2: "VEC2", 3: "VEC3", 4: "VEC4", 16: "MAT4" } as Record<number, string>)[
          width
        ]
    )
      throw new Error(
        `Expected ${count ?? "valid"} rows of width ${width} in accessor ${index}. Export the mesh again.`,
      );
    const readRows = (item: NonNullable<typeof a>) => {
      const source = item.bufferView!;
      const view = this.model.bufferViews?.[source];
      const rows = accessorView(
        {
          accessors: [{ ...item, bufferView: 0, sparse: undefined }],
          bufferViews: [{ ...view, buffer: 0, byteOffset: 0 }],
        },
        this.view(source),
        0,
      );
      if (!rows || rows.stride < rows.elementBytes || rows.start < 0)
        throw new Error(`Incomplete accessor ${index}.`);
      return rows.read;
    };
    const get = a.bufferView === undefined ? undefined : readRows(a);
    const data = new Float64Array(length * width);
    if (get) {
      for (let row = 0, k = 0; row < length; row++)
        for (let c = 0; c < width; c++) data[k++] = get(row, c);
    }
    if (a.sparse) {
      const { indices, values, count: n } = a.sparse as Sparse;
      if (n > length) throw new Error(`Too many sparse values in accessor ${index}.`);
      const at = readRows({ ...indices, count: n, type: "SCALAR" });
      const get = readRows({ ...a, byteOffset: 0, ...values, count: n });
      let last = -1;
      for (let j = 0; j < n; j++) {
        const row = at(j, 0);
        if (!Number.isInteger(row) || row <= last || row >= length)
          throw new Error(`Bad sparse index in accessor ${index}.`);
        last = row;
        for (let c = 0; c < width; c++) data[row * width + c] = get(j, c);
      }
    }
    if (!data.every(Number.isFinite))
      throw new Error(`Non-finite value in accessor ${index}. Export finite numbers.`);
    return data;
  }
}
