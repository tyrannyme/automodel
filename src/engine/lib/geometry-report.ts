/** What a finished GLB holds, in metres with Z up and the front at -Y. */
export interface GeometryReport {
  coordinateSystem: string;
  meshCount: number;
  vertices: number;
  triangles: number;
  bounds: { min: number[]; max: number[]; size: number[] };
  objects: Array<{
    name: string;
    vertices: number;
    triangles: number;
    polygons: number;
    uvLayers: string[];
    materials: string[];
    scale: number[];
    negativeScale: boolean;
  }>;
  materials: Array<{ name: string; usesNodes: boolean; nodeTypes: string[]; images: string[] }>;
  warnings: string[];
  /** The model's own animation clips. */
  clips?: Array<{
    name: string;
    loop: boolean;
    seconds: number;
    parts: string[];
    /** The expressions the clip keys. */
    expressions?: string[];
  }>;
  /** Morphs: the meshes each moves, how many vertices, and how far in meters. */
  expressions?: Array<{ name: string; meshes: string[]; vertices: number; reach: number }>;
  /** Clips on armatures the model brought, such as an imported Mixamo rig; loop is null when unmarked. */
  rigClips?: Array<{ name: string; loop: boolean | null; seconds: number; rig: string }>;
  /** What is probably not meant, as Flesh says it: a part that hangs in the air, a shell inside out. */
  notes?: string[];
  /** What would make the model better, as Flesh says it. */
  ideas?: string[];
  /** What the script printed, last 4,000 characters. */
  printed?: string;
  /** Pack modules the script imported, directly or through another module. */
  modules?: string[];
}
