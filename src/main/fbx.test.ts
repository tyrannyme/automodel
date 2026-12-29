import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { AnimationMixer, LoopOnce, Mesh, SkinnedMesh, Vector3, type Group } from "three";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { writeGlb } from "../shared/glb.ts";
import { writeFbx } from "./fbx/write.ts";

const open = (bytes: Buffer) => new FBXLoader().parse(new Uint8Array(bytes).buffer, "");
const close = (a: number, b: number) =>
  assert.ok(Math.abs(a - b) < 0.00002, `${a} should be near ${b}`);

function triangle() {
  const chunks: Buffer[] = [],
    bufferViews: object[] = [],
    accessors: object[] = [];
  const view = (data: ArrayBufferView) => {
    const buffer = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    bufferViews.push({
      buffer: 0,
      byteOffset: Buffer.concat(chunks).length,
      byteLength: buffer.length,
    });
    chunks.push(buffer, Buffer.alloc(-buffer.length & 3));
    return bufferViews.length - 1;
  };
  const add = (type: string, count: number, values: number[], extra = {}) =>
    accessors.push({
      type,
      count,
      componentType: 5126,
      bufferView: view(Float32Array.from(values)),
      ...extra,
    }) - 1;
  const positions =
    accessors.push({
      type: "VEC3",
      count: 3,
      componentType: 5122,
      normalized: true,
      sparse: {
        count: 2,
        indices: { componentType: 5121, bufferView: view(new Uint8Array([1, 2])) },
        values: { bufferView: view(new Int16Array([32767, 0, 0, 0, 32767, 0])) },
      },
    }) - 1;
  const attributes = {
    POSITION: positions,
    NORMAL: add("VEC3", 3, [0, 0, 1, 0, 0, 1, 0, 0, 1]),
    COLOR_0: add("VEC3", 3, [0.25, 0, 1, 0, 1, 0, 1, 0, 0]),
    TEXCOORD_0: add("VEC2", 3, [0, 0, 1, 0, 0, 1]),
  };
  const indices =
    accessors.push({
      type: "SCALAR",
      count: 3,
      componentType: 5125,
      bufferView: view(new Uint32Array([0, 1, 2])),
    }) - 1;
  const primitive = { attributes, indices, material: 0 };
  const input = add("SCALAR", 2, [0, 1], { min: [0], max: [1] });
  const make = (options = {}) => {
    const binary = Buffer.concat(chunks);
    return writeGlb(
      {
        asset: { version: "2.0" },
        extensionsRequired: ["KHR_mesh_quantization"],
        buffers: [{ byteLength: binary.length }],
        bufferViews,
        accessors,
        materials: [
          { name: "Blue", pbrMetallicRoughness: { baseColorFactor: [0, 0, 1, 1] } },
          { name: "Red" },
        ],
        scenes: [{ nodes: [0] }],
        nodes: [{ name: "Panel", mesh: 0 }],
        meshes: [{ primitives: [primitive] }],
        ...options,
      },
      binary,
    );
  };
  return { input, add, make, primitive };
}

test("collapsed triangles and primitives without normals stay out of smooth groups", () => {
  const { make, primitive, add } = triangle();
  const { POSITION } = primitive.attributes;
  const collapsed = add("VEC3", 3, [0, 0, 0, 1, 0, 0, 1, 1e-12, 0]);
  const primitives = [
    primitive,
    { attributes: { POSITION } },
    { attributes: { ...primitive.attributes, POSITION: collapsed } },
  ];
  const { fbx } = writeFbx(make({ meshes: [{ primitives }] }));
  // FBXLoader exposes normals but drops smoothing groups. Read the three
  // uncompressed integers after the array tag, count, encoding and length.
  const tag = "Smoothingi";
  const start = fbx.indexOf(tag) + tag.length + 12;
  assert.deepEqual(
    [0, 4, 8].map((i) => fbx.readInt32LE(start + i)),
    [1, 0, 0],
  );
  assert.equal(meshes(open(fbx))[0]!.geometry.attributes.position!.count, 9);
});

test("binary FBX keeps the pivot, instances, primitive slots, colour, normals and UVs", () => {
  const { make, primitive } = triangle();
  const glb = make({
    nodes: [
      { name: "Hinge", translation: [1, 0, 0], children: [1, 2] },
      { name: "Leaf", mesh: 0, scale: [-1, 1, 1] },
      { name: "Leaf", mesh: 0, translation: [3, 0, 0] },
    ],
    meshes: [{ primitives: [primitive, { ...primitive, material: 1 }] }],
  });
  const { fbx } = writeFbx(glb);
  assert.deepEqual(writeFbx(glb).fbx, fbx);
  assert.equal(fbx.readUInt32LE(23), 7400);
  const root = open(fbx);
  const hinge = root.getObjectByName("Hinge")!;
  const [left, right] = hinge.children as Mesh[];
  assert.equal(left!.name, "Leaf");
  assert.equal(right!.name, "Leaf");
  for (const [mesh, x] of [
    [left!, 0],
    [right!, 5],
  ] as const) {
    const { geometry, material } = mesh;
    assert.ok(Array.isArray(material));
    assert.deepEqual(
      material.map((m) => m.name),
      ["Blue", "Red"],
    );
    assert.deepEqual(
      geometry.groups.map((g) => g.materialIndex),
      [0, 1],
    );
    assert.equal(geometry.attributes.position!.count, 6);
    close(mesh.localToWorld(mesh.getVertexPosition(1, new Vector3())).x, x);
    close(geometry.attributes.normal!.getZ(0), 1);
    close(geometry.attributes.color!.getX(0), 0.25);
    close(geometry.attributes.uv!.getY(2), 0);
  }
});

test("STEP holds to the key, cubic tangents bend a path and a take records the loop", () => {
  const { input, add, make } = triangle();
  const animation = (name: string, output: number, interpolation: string) => ({
    name,
    extras: { loop: true },
    channels: [{ sampler: 0, target: { node: 0, path: "translation" } }],
    samplers: [{ input, output, interpolation }],
  });
  const { fbx, clips } = writeFbx(
    make({
      animations: [
        animation("snap", add("VEC3", 2, [0, 0, 0, 1, 0, 0]), "STEP"),
        animation(
          "bounce",
          add("VEC3", 6, [0, 0, 0, 0, 0, 0, 4, 0, 0, -4, 0, 0, 0, 0, 0, 0, 0, 0]),
          "CUBICSPLINE",
        ),
      ],
    }),
  );
  assert.deepEqual(clips, ["bounce", "snap"]);
  assert.ok(fbx.includes("loop"));
  const root = open(fbx);
  const panel = root.getObjectByName("Panel")!;
  for (const clip of root.animations) {
    const mixer = new AnimationMixer(root);
    const action = mixer.clipAction(clip).setLoop(LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    for (const time of [0, 0.15, 0.5, 0.999, 1]) {
      mixer.setTime(time);
      close(panel.position.x, clip.name === "snap" ? Number(time === 1) : 4 * time * (1 - time));
    }
    mixer.stopAllAction();
  }
});

test("a scaled joint keeps the inverse bind even when its resting pose differs", () => {
  const { add, primitive, make } = triangle();
  const attributes = {
    ...primitive.attributes,
    JOINTS_0: add("VEC4", 3, Array(12).fill(0)),
    WEIGHTS_0: add("VEC4", 3, [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]),
  };
  const inverseBindMatrices = add("MAT4", 1, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -1, 0, 0, 1]);
  const glb = make({
    nodes: [
      { name: "Parent", children: [1, 2] },
      { name: "Joint", translation: [3, 0, 0], scale: [2, 1, 1] },
      { name: "Panel", mesh: 0, skin: 0 },
    ],
    skins: [{ joints: [1], inverseBindMatrices }],
    meshes: [{ primitives: [{ ...primitive, attributes }] }],
  });
  const root = open(writeFbx(glb).fbx);
  root.updateMatrixWorld(true);
  const mesh = root.getObjectByName("Panel");
  assert.ok(mesh instanceof SkinnedMesh);
  close(mesh.getVertexPosition(0, new Vector3()).x, 1);
  close(mesh.getVertexPosition(1, new Vector3()).x, 3);
});

function meshes(root: Group) {
  const meshes: Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof Mesh) meshes.push(o);
  });
  return meshes;
}

for (const name of ["expressive-head", "skinned-worm", "jointed-critter"]) {
  test(`the FBX matches every triangle corner at rest and throughout each ${name} clip`, async () => {
    const glb = fs.readFileSync(new URL(`../../fixtures/${name}.glb`, import.meta.url));
    const { scene, animations } = await new GLTFLoader().parseAsync(new Uint8Array(glb).buffer, "");
    const root = open(writeFbx(glb).fbx);
    assert.equal(root.animations.length, animations.length);
    const pairs = meshes(scene).map((mesh) => {
      const other = root.getObjectByName(mesh.name);
      assert.ok(other instanceof Mesh);
      assert.deepEqual(other.morphTargetDictionary, mesh.morphTargetDictionary);
      return [mesh, other] as const;
    });
    function compare() {
      scene.updateMatrixWorld(true);
      root.updateMatrixWorld(true);
      const a = new Vector3(),
        b = new Vector3();
      for (const [mesh, other] of pairs) {
        const { index, attributes } = mesh.geometry;
        const count = index?.count ?? attributes.position!.count;
        assert.equal(other.geometry.attributes.position!.count, count);
        for (let i = 0; i < count; i++) {
          mesh.getVertexPosition(index?.getX(i) ?? i, a).applyMatrix4(mesh.matrixWorld);
          other.getVertexPosition(i, b).applyMatrix4(other.matrixWorld);
          close(a.distanceTo(b), 0);
        }
      }
    }
    compare();
    for (const clip of animations) {
      const take = root.animations.find((t) => t.name === clip.name)!;
      close(take.duration, clip.duration);
      const mixers = [new AnimationMixer(scene), new AnimationMixer(root)];
      mixers[0]!.clipAction(clip).play();
      mixers[1]!.clipAction(take).play();
      for (let frame = 0; frame < 30; frame++) {
        for (const mixer of mixers) mixer.setTime((frame * clip.duration) / 30);
        compare();
      }
      for (const mixer of mixers) mixer.stopAllAction();
    }
  });
}

test("two parts with the same name can turn independently through half a circle", () => {
  const { input, add, make } = triangle();
  const output = add("VEC4", 2, [0, 0, 0, 1, 0, 0, 1, 0]);
  const { fbx } = writeFbx(
    make({
      nodes: [
        { name: "Pair", children: [1, 2] },
        { name: "Dial", mesh: 0 },
        { name: "Dial", mesh: 0 },
      ],
      animations: [
        {
          name: "Turn",
          samplers: [{ input, output }],
          channels: [{ sampler: 0, target: { node: 2, path: "rotation" } }],
        },
      ],
    }),
  );
  const root = open(fbx);
  const mixer = new AnimationMixer(root);
  mixer.clipAction(root.animations[0]!).play();
  mixer.setTime(0.5);
  const [fixed, moving] = meshes(root);
  close(fixed!.quaternion.z, 0);
  close(moving!.quaternion.z, Math.SQRT1_2);
});

test("rapid multi-axis turns leave enough space for the original keys on import", () => {
  const { add, make } = triangle();
  const input = add("SCALAR", 3, [0, 1 / 24, 2 / 24]);
  const output = add("VEC4", 3, [0, 0, 0, 1, 0.5, 0.5, 0.5, 0.5, 0, 0, 0, 1]);
  const { fbx } = writeFbx(
    make({
      animations: [
        {
          name: "Swing",
          samplers: [{ input, output }],
          channels: [{ sampler: 0, target: { node: 0, path: "rotation" } }],
        },
      ],
    }),
  );
  const root = open(fbx);
  const { times } = root.animations[0]!.tracks[0]!;
  assert.ok(times.includes(Math.fround(1 / 24)));
  for (let i = 1; i < times.length; i++) assert.ok((times[i]! - times[i - 1]!) * 24 > 0.01);
  const mixer = new AnimationMixer(root);
  mixer.clipAction(root.animations[0]!).play();
  mixer.setTime(1 / 24);
  close(meshes(root)[0]!.quaternion.w, 0.5);
});
