import { Quaternion, Vector3 } from "three";
import { z } from "zod";
import { accessorView, type GlbDocument } from "./glb-complexity.ts";

/** One moment of a clip that a scene object is held in, instead of its rest pose. */
export const poseSchema = z.strictObject({
  clip: z.string().trim().min(1),
  seconds: z.number().nonnegative(),
});
export type ScenePose = z.infer<typeof poseSchema>;

interface Animation {
  name?: string;
  channels?: Array<{ sampler?: number; target?: { node?: number; path?: string } }>;
  samplers?: Array<{ input?: number; output?: number; interpolation?: string }>;
}
const animationsOf = (document: object) =>
  (document as { animations?: Animation[] }).animations ?? [];

/**
 * The document with its nodes where the clip has them at that time, or undefined when it has
 * no such clip. Morph targets are left alone: they move no node.
 */
export function posedDocument(
  document: GlbDocument,
  binary: Uint8Array | undefined,
  { clip: name, seconds }: ScenePose,
): GlbDocument | undefined {
  const clip = animationsOf(document).find((item) => item.name === name);
  if (!clip) return undefined;
  const nodes = (document.nodes ?? []).map((node) => ({ ...node }));
  for (const { sampler: index, target } of clip.channels ?? []) {
    const node = nodes[target?.node ?? -1];
    const path = target?.path;
    if (!node || (path !== "translation" && path !== "rotation" && path !== "scale")) continue;
    const sampler = clip.samplers?.[index ?? -1];
    const times = accessorView(document, binary, sampler?.input);
    const values = accessorView(document, binary, sampler?.output);
    if (!times || !values) continue;
    const value = sample(times, values, sampler!.interpolation, seconds);
    if (path === "rotation") node.rotation = value as [number, number, number, number];
    else node[path] = value as [number, number, number];
  }
  return { ...document, nodes };
}

type View = NonNullable<ReturnType<typeof accessorView>>;

/** A channel's value at a time, held at its first and last key as glTF asks. */
function sample(times: View, values: View, interpolation = "LINEAR", seconds: number): number[] {
  const cubic = interpolation === "CUBICSPLINE";
  // A cubic key is an in-tangent, a value and an out-tangent.
  const at = (key: number, part = 1) =>
    Array.from({ length: values.width }, (_, i) => values.read(cubic ? key * 3 + part : key, i));
  const last = times.count - 1;
  let key = 0;
  while (key < last && times.read(key + 1, 0) <= seconds) key += 1;
  const from = times.read(key, 0);
  if (key === last || seconds <= from || interpolation === "STEP") return at(key);
  const span = times.read(key + 1, 0) - from;
  const t = (seconds - from) / span;
  const [a, b] = [at(key), at(key + 1)];
  const turn = values.width === 4;
  if (!cubic) {
    if (turn) return new Quaternion(...a).slerp(new Quaternion(...b), t).toArray();
    return new Vector3(...a).lerp(new Vector3(...b), t).toArray();
  }
  const [out, into] = [at(key, 2), at(key + 1, 0)];
  const [t2, t3] = [t * t, t * t * t];
  const value = a.map(
    (start, i) =>
      (2 * t3 - 3 * t2 + 1) * start +
      span * (t3 - 2 * t2 + t) * out[i]! +
      (3 * t2 - 2 * t3) * b[i]! +
      span * (t3 - t2) * into[i]!,
  );
  return turn ? new Quaternion(...value).normalize().toArray() : value;
}
