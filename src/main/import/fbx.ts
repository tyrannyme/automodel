import { Matrix4, Vector3 } from "three";
import { check, Glb } from "./glb.ts";
import { readFbx, type FbxObject } from "./fbx-tree.ts";
import { axes, geometric, localTransform, inherited } from "./fbx-transform.ts";
import { geometry } from "./fbx-mesh.ts";
import { animations } from "./fbx-animation.ts";
import { deform, poses, type Shape } from "./fbx-deform.ts";
import { materials } from "./fbx-material.ts";

export function importFbx(file: string) {
  const scene = readFbx(file),
    glb = new Glb();
  const { material, missing } = materials(file, glb);
  const models = scene.all("Model"),
    nodes = new Map<FbxObject, number>(),
    parents = new Map<FbxObject, FbxObject>();
  const targets = new Map<FbxObject, Shape[]>();
  const bind = poses(scene);
  const basis = axes(scene.settings);
  const converted =
    !basis.equals(new Matrix4()) || scene.all("Deformer").some((d) => d.kind === "Skin");
  if (converted) {
    glb.roots.push(0);
    glb.nodes.push({ name: "FBX", matrix: basis.elements, children: [] });
  }
  const pivot = new Map<FbxObject, number>(),
    sources = new Map<FbxObject, FbxObject[]>(),
    split = new Set<FbxObject>();
  for (const m of models)
    for (const child of m.connected("Model")) {
      check(!parents.has(child), "An FBX object has several parents.");
      parents.set(child, m);
    }
  let work = 0;
  for (const m of models) {
    const chain: FbxObject[] = [];
    let p = parents.get(m);
    if (m.number("InheritType", 1) !== 1 && p) {
      split.add(p);
      while (p) {
        check(chain.length < 512 && ++work <= 500000, "Invalid or overly deep scale hierarchy.");
        chain.push(p);
        if (p.number("InheritType", 1) !== 0) break;
        p = parents.get(p);
      }
      sources.set(m, chain);
    }
    const local = localTransform(m).evaluate();
    const { position, q, scale } = inherited(
      m,
      chain,
      local,
      (p) => new Vector3(...p.vector("Lcl Scaling", 1)),
    );
    const translation = position.toArray(),
      rotation = q.toArray(),
      s = scale.toArray();
    check(
      [...translation, ...rotation, ...s].every(Number.isFinite),
      m.name + ": invalid transform.",
    );
    nodes.set(m, glb.nodes.push({ name: m.name, translation, rotation, scale: s }) - 1);
  }
  for (const m of split) {
    const index = nodes.get(m)!,
      node = glb.nodes[index];
    pivot.set(
      m,
      glb.nodes.push({
        name: m.name + " pivot",
        translation: node.translation!,
        rotation: node.rotation!,
        children: [index],
      }) - 1,
    );
    delete node.translation;
    delete node.rotation;
  }
  for (const m of models) {
    const parent = parents.get(m);
    const above = parent ? (sources.has(m) ? pivot.get(parent)! : nodes.get(parent)!) : undefined;
    const children =
      above !== undefined
        ? (glb.nodes[above].children ??= [])
        : converted
          ? glb.nodes[0].children!
          : glb.roots;
    const index = nodes.get(m)!;
    children.push(pivot.get(m) ?? index);
    const g = m.get("Vertices") ? m : m.connected("Geometry").find((g) => g.kind === "Mesh");
    if (!g) continue;
    try {
      g.spend(8 * g.name.length);
      const offset = geometric(m);
      const shapes = deform(glb, m, g, offset, nodes, bind);
      if (shapes.shapes.length) targets.set(m, shapes.shapes);
      const primitives = geometry(
        glb,
        g,
        offset,
        m.connected("Material"),
        shapes.attributes,
        material,
      );
      glb.nodes[index].mesh =
        glb.meshes.push({ name: g.name || m.name, primitives, ...shapes.extras }) - 1;
    } catch (error) {
      throw new Error(m.name + ": " + (error as Error).message, { cause: error });
    }
  }
  const clips = animations(scene, glb, nodes, targets, { pivot, sources });
  return { bytes: glb.finish(), clips, missingTextures: [...missing].sort(), leftOut: [] };
}
