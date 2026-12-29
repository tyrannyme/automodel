import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { encodePng } from "../../agent/lib/image-limits.ts";
import { validateBytes } from "gltf-validator";
import { inspectGlbComplexity } from "../shared/glb-complexity.ts";
import { parseGlb } from "../shared/glb.ts";
import { convertModelFile } from "./model-convert.ts";

function files(t: TestContext, extension: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "catkit-read-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const source = path.join(dir, "part." + extension),
    output = path.join(dir, "part.glb");
  async function convert(bytes: string | Buffer) {
    fs.writeFileSync(source, bytes);
    const result = await convertModelFile(source, output);
    const glb = fs.readFileSync(output);
    const { issues } = await validateBytes(glb);
    assert.equal(issues.numErrors, 0, JSON.stringify(issues.messages));
    await convertModelFile(source, output, true);
    assert.deepEqual(fs.readFileSync(output), glb);
    return {
      result,
      glb,
      ...(parseGlb(glb) as { document: Record<string, any>; binary: Uint8Array }),
    };
  }
  return { source, output, convert };
}

function ints(...values: number[]) {
  const bytes = Buffer.alloc(values.length * 4);
  values.forEach((n, i) => bytes.writeInt32LE(n, 4 * i));
  return bytes;
}
const join = (...items: (string | Buffer)[]) =>
  Buffer.concat(items.map((item) => (typeof item === "string" ? Buffer.from(item) : item)));
const chunk = (id: string, body: Buffer) => join(id, ints(body.length, 0), body);
const vox = (...parts: Buffer[]) =>
  join("VOX ", ints(150), "MAIN", ints(0, Buffer.concat(parts).length), ...parts);
const bar = [
  chunk("SIZE", ints(2, 1, 1)),
  chunk("XYZI", join(ints(2), Buffer.from([0, 0, 0, 1, 1, 0, 0, 1]))),
];

test("VOX turns a bar, omits a hidden layer declared last and merges matching faces", async (t) => {
  const { convert } = files(t, "vox");
  const { result, glb, document } = await convert(
    vox(
      ...bar,
      chunk("nGRP", ints(0, 0, 2, 1, 2)),
      chunk("nTRN", join(ints(1, 0, 3, -1, 0, 1, 1, 2), "_r", ints(2), "17")),
      chunk("nTRN", ints(2, 0, 4, -1, 1, 1, 0)),
      chunk("nSHP", ints(3, 0, 1, 0, 0)),
      chunk("nSHP", ints(4, 0, 1, 0, 0)),
      chunk("LAYR", join(ints(1, 1, 7), "_hidden", ints(1), "1", ints(-1))),
    ),
  );
  assert.deepEqual(result.voxels, { count: 2, size: [1, 2, 1], colors: 1 });
  assert.equal(document.nodes[0].name, "part");
  const facts = inspectGlbComplexity(glb);
  assert.equal(facts.triangles, 12);
  assert.deepEqual(facts.bounds, { min: [-1 / 32, 0, -1 / 16], max: [1 / 32, 1 / 16, 1 / 16] });
});

test("VOX rejects a cut chunk, a cyclic graph and an impossible cell count before writing", async (t) => {
  const { convert, output } = files(t, "vox");
  for (const bytes of [
    vox(...bar).subarray(0, -1),
    vox(...bar, chunk("nGRP", ints(0, 0, 1, 0))),
    vox(bar[0], chunk("XYZI", ints(2147483647))),
  ]) {
    await assert.rejects(convert(bytes), /could not convert part.vox/);
    assert.ok(!fs.existsSync(output));
  }
});

const triangle = `Vertices: *9 { a: 0,0,0,100,0,0,0,100,0 }
 PolygonVertexIndex: *3 { a: 0,1,-3 }`;
function fbx(objects: string, links = "", other = "") {
  return `FBXHeaderExtension: { FBXVersion: 7500 }
 Objects: { ${objects} }
 Connections: { ${links} }
 ${other}`;
}

test("FBX preserves pivots, geometry offsets, UV seams, colours and material slots", async (t) => {
  const { convert } = files(t, "fbx");
  const { glb, document, binary } = await convert(
    fbx(
      `
 Model: 1, "Model::Arm", "Null" { Properties70: {
 P: "PreRotation","Vector3D","","",0,0,90
 P: "PostRotation","Vector3D","","",0,0,45
 P: "RotationPivot","Vector3D","","",100,0,0
 P: "Lcl Rotation","Vector3D","","",0,0,45
 } }
 Model: 2, "Model::Hand", "Mesh" { Properties70: { P: "GeometricTranslation","Vector3D","","",0,0,100 } }
 Geometry: 3, "Geometry::Fingers", "Mesh" {
 Vertices: *15 { a: 0,0,0,100,0,0,50,50,0,100,100,0,0,100,0 }
 PolygonVertexIndex: *8 { a: 0,1,2,3,-5, 2,1,-4 }
 LayerElementUV: 0 { MappingInformationType: "ByPolygonVertex" UV: 0,0,1,0,1,1,0,1 UVIndex: 0,1,2,2,3,0,1,2 }
 LayerElementUV: 1 { MappingInformationType: "AllSame" UV: 0.25,0.75 }
 LayerElementColor: 0 { MappingInformationType: "ByPolygon" Colors: 0.5,0,0,0.5,0,1,0,1 }
 LayerElementMaterial: 0 { Materials: 0,1 }
 }
 Material: 4, "Material::Red","" {}
 Material: 5, "Material::Green","" {}
 `,
      `C: "OO",2,1 C: "OO",3,2 C: "OO",4,2 C: "OO",5,2`,
    ),
  );
  const first = document.meshes[0].primitives[0].attributes.COLOR_0;
  const view = document.bufferViews[document.accessors[first].bufferView];
  const color = new Float32Array(binary.buffer, binary.byteOffset + view.byteOffset, 4);
  assert.deepEqual([...color], [Math.fround(0.21404114048223255), 0, 0, 0.5]);
  assert.equal(document.nodes[1].name, "Arm");
  assert.deepEqual(document.nodes[1].children, [2]);
  assert.equal(document.nodes[2].name, "Hand");
  assert.equal(document.meshes[0].name, "Fingers");
  assert.equal(inspectGlbComplexity(glb).triangles, 4);
  assert.deepEqual(
    inspectGlbComplexity(glb).bounds!.min.map((v) => Math.round(v * 100) + 0),
    [0, -100, 100],
  );
  for (const [i, p] of document.meshes[0].primitives.entries()) {
    assert.equal(p.material, i);
    assert.ok(p.attributes.COLOR_0 && p.attributes.TEXCOORD_1);
  }
});

test("FBX reads embedded and neighbouring images but excludes paths through symlinks", async (t) => {
  const { source, convert } = files(t, "FBX");
  const dir = path.dirname(source),
    root = path.join(dir, "models");
  fs.mkdirSync(root);
  const png = Buffer.from(encodePng(Uint8Array.of(255, 0, 0, 255), { width: 1, height: 1 }));
  fs.writeFileSync(path.join(dir, "beside.png"), png);
  fs.writeFileSync(path.join(root, "other.png"), png);
  if (process.platform !== "win32") fs.symlinkSync(os.tmpdir(), path.join(dir, "escape"));
  const { result, document } = await convert(
    fbx(
      `
 Model: 1,"Model::Panel","Mesh" { ${triangle} }
 Material: 2,"Material::Paint","" {}
 Texture: 3,"Texture::Red","" { RelativeFilename: "maps/beside.png" }
 Texture: 4,"Texture::Glow","" { RelativeFilename: "models/other.png" }
 Texture: 5,"Texture::Bump","" {}
 Video: 6,"Video::Normal","Clip" { Content: ,"${png.toString("base64")}" }
 Texture: 7,"Texture::Away","" { RelativeFilename: "../private/missing.png" }
 ${process.platform !== "win32" ? 'Texture: 8,"Texture::Link","" { RelativeFilename: "escape" }' : ""}
 `,
      `C:"OO",2,1 C:"OP",3,2,"DiffuseColor" C:"OP",4,2,"EmissiveColor" C:"OP",5,2,"NormalMap" C:"OO",6,5 C:"OP",7,2,"TransparencyFactor" C:"OP",8,2,"TransparencyFactor"`,
    ),
  );
  assert.equal(document.images.length, 3);
  assert.deepEqual(result.missingTextures, [
    ...(process.platform !== "win32" ? ["escape (outside the model's folder)"] : []),
    "missing.png (outside the model's folder)",
  ]);
});

test("A broken FBX leaves no output", async (t) => {
  const { convert, output } = files(t, "fbx");
  const model = fbx(`Model: 1,"Model::Panel","Mesh" { ${triangle} }`);
  for (const bad of [
    model.slice(0, -3),
    model.replace("-3", "-30"),
    model.replace("*9", "*900"),
    model.replace("-3", "2"),
  ]) {
    await assert.rejects(convert(bad), /could not convert part.fbx/);
    assert.ok(!fs.existsSync(output));
  }
});

test("FBX keeps the strongest four weights, a pose fallback and named shape deltas", async (t) => {
  const { convert } = files(t, "fbx");
  const bones = [0, 1, 2, 3, 4];
  const I = "1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1";
  const { document: d, binary } = await convert(
    fbx(
      `
 Model: 1,"Model::Body","Mesh" {}
 Geometry: 2,"Geometry::Body","Mesh" { ${triangle} }
 Deformer: 3,"Deformer::Rig","Skin" {}
 Deformer: 4,"Deformer::Face","BlendShape" {}
 Deformer: 5,"SubDeformer::Smile","BlendShapeChannel" { DeformPercent: 25 FullWeights: 100 }
 Geometry: 6,"Geometry::Smile","Shape" { Indexes: 1 Vertices: 0,10,0 }
 Pose: 7,"Pose::Rest","BindPose" { PoseNode: { Node: 1 Matrix: ${I} } }
 ${bones
   .map(
     (i) => `Model: ${10 + i},"Model::Bone${i}","LimbNode" {}
 Deformer: ${20 + i},"SubDeformer::Bone${i}","Cluster" {
 Indexes: 0,1,2 Weights: ${i + 1},1,1 TransformLink: ${I}
 }`,
   )
   .join("\n")}`,
      `C:"OO",2,1 C:"OO",3,2 C:"OO",4,2 C:"OO",5,4 C:"OO",6,5
 ${bones.map((i) => `C:"OO",${10 + i},${20 + i} C:"OO",${20 + i},3`).join("\n")}`,
    ),
  );
  const p = d.meshes[0].primitives[0];
  const offset = (i: number) =>
    d.bufferViews[d.accessors[i].bufferView].byteOffset + binary.byteOffset;
  assert.deepEqual(
    [...new Uint16Array(binary.buffer, offset(p.attributes.JOINTS_0), 4)],
    [4, 3, 2, 1],
  );
  assert.deepEqual(
    [...new Float32Array(binary.buffer, offset(p.attributes.WEIGHTS_0), 4)],
    [5, 4, 3, 2].map((n) => Math.fround(n / 14)),
  );
  assert.deepEqual(d.meshes[0].extras.targetNames, ["Smile"]);
  assert.deepEqual(d.meshes[0].weights, [0.25]);
  assert.equal(new Float32Array(binary.buffer, offset(p.targets[0].POSITION), 9)[4], 10);
});

test("FBX takes start at zero and bake a turn about an offset pivot and a shape channel", async (t) => {
  const { convert } = files(t, "fbx");
  const {
    document: d,
    binary,
    result,
  } = await convert(
    fbx(
      `
 Model: 1,"Model::Fan","Mesh" { Properties70: { P:"RotationPivot","Vector3D","","",100,0,0 } }
 Geometry: 2,"Geometry::Fan","Mesh" { ${triangle} }
 Deformer: 3,"Deformer::Face","BlendShape" {}
 Deformer: 4,"SubDeformer::Smile","BlendShapeChannel" { FullWeights: 100 }
 Geometry: 5,"Geometry::Smile","Shape" { Indexes: 1 Vertices: 0,10,0 }
 AnimationStack: 6,"AnimStack::Turn","" { Properties70: {
 P:"LocalStart","KTime","","",46186158000
 P:"LocalStop","KTime","","",92372316000 } }
 AnimationLayer: 7,"AnimLayer::Turn","" {}
 AnimationCurveNode: 8,"AnimCurveNode::R","" {}
 AnimationCurve: 9,"AnimCurve::","" { KeyTime: 46186158000,92372316000 KeyValueFloat: 0,360 }
 AnimationStack: 10,"AnimStack::Grin","" {}
 AnimationLayer: 11,"AnimLayer::Smile","" {}
 AnimationCurveNode: 12,"AnimCurveNode::DeformPercent","" {}
 AnimationCurve: 13,"AnimCurve::","" { KeyTime: 0,46186158000 KeyValueFloat: 0,100 }
 `,
      `C:"OO",2,1 C:"OO",3,2 C:"OO",4,3 C:"OO",5,4
 C:"OO",7,6 C:"OO",8,7 C:"OP",8,1,"Lcl Rotation" C:"OP",9,8,"d|Z"
 C:"OO",11,10 C:"OO",12,11 C:"OP",12,4,"DeformPercent" C:"OP",13,12,"d|DeformPercent"`,
    ),
  );
  assert.deepEqual(result.clips, ["Turn", "Grin"]);
  const [turn, grin] = d.animations;
  assert.deepEqual(
    d.animations.map((a: { name: string }) => a.name),
    result.clips,
  );
  const read = (a: number) => {
    const view = d.bufferViews[d.accessors[a].bufferView];
    return new Float32Array(
      binary.buffer,
      binary.byteOffset + view.byteOffset,
      view.byteLength / 4,
    );
  };
  const sampler =
    turn.samplers[turn.channels.find((c: any) => c.target.path === "translation").sampler];
  const times = read(sampler.input),
    translation = read(sampler.output);
  assert.equal(times[0], 0);
  assert.equal(times.at(-1), 1);
  assert.equal(translation[times.indexOf(0.5) * 3], 200);
  assert.equal(grin.channels[0].target.path, "weights");
  assert.deepEqual([...read(grin.samplers[0].output)], [0, 1]);
});

test("FBX 6.1 reads geometry on the model, string connections and cubic take channels", async (t) => {
  const { convert } = files(t, "fbx");
  const { document: d } = await convert(`FBXHeaderExtension: { FBXVersion: 6100 }
 Objects: { Model:"Model::Arm","Mesh" { ${triangle}
 Properties60: { Property:"Lcl Translation","Lcl Translation","A",0,1,0
 Property:"Smile","Number","A",42 }
 Shape:"Smile" { Indexes:0 Vertices:0,1,0 } }
 Material:"Material::Paint","" {} }
 Connections: { Connect:"OO","Material::Paint","Model::Arm" }
 Takes: { Take:"Raise" { LocalTime:0,46186158000
 Model:"Model::Arm" { Channel:"Transform" { Channel:"T" { Channel:"Y" {
 KeyCount:2 Key: 0,1,U,s,0,0,n,46186158000,3,U,s,0,0,n
 } } } } } }`);
  assert.equal(d.nodes[1].translation[1], 1);
  assert.equal(d.materials[0].name, "Paint");
  assert.deepEqual(d.meshes[0].weights, [0.42]);
  assert.equal(d.animations[0].name, "Raise");
  const output = d.accessors[d.animations[0].samplers[0].output];
  assert.ok(output.count > 2);
});

test("FBX scale inheritance distinguishes RrSs, RSrs and Rrs under a non-uniform parent", async (t) => {
  const { convert, output } = files(t, "fbx");
  for (const [mode, width, height] of [
    [0, 3, 2],
    [1, 2, 3],
    [2, 1, 1],
  ]) {
    const { glb } = await convert(
      fbx(
        `
 Model:1,"Model::Base","Null" { Properties70: { P:"Lcl Scaling","Vector3D","","",2,3,1 } }
 Model:2,"Model::Tip","Mesh" { ${triangle}
 Properties70: {
 P:"Lcl Translation","Vector3D","","",100,0,0
 P:"Lcl Rotation","Vector3D","","",0,0,90
 P:"InheritType","enum","","",${mode}
 } }`,
        `C:"OO",2,1`,
      ),
    );
    const facts = inspectGlbComplexity(glb);
    assert.deepEqual(facts.dimensions!.map(Math.round), [width, height, 0]);
    assert.equal(Math.round(facts.bounds!.max[0]), 2);
    fs.unlinkSync(output);
  }
});

test("FBX rejects conflicting IDs, cycles, bad transforms and excessive key expansion", async (t) => {
  const { convert, output } = files(t, "fbx");
  const mesh = `Model:1,"Model::Panel","Mesh" { ${triangle} }`;
  for (const text of [
    fbx(mesh + mesh),
    fbx(mesh, 'C:"OO",1,1'),
    fbx(
      mesh.replace(
        "Vertices:",
        'Properties70: { P:"Lcl Scaling","Vector3D","","",1,NaN,1 } Vertices:',
      ),
    ),
    fbx(
      mesh +
        `
 AnimationStack: 2,"AnimStack::Long","" {}
 AnimationLayer: 3,"AnimLayer::Layer","" {}
 AnimationCurveNode:4,"AnimCurveNode::R","" {}
 AnimationCurve:5,"AnimCurve::","" { KeyTime:0,461861580000000 KeyValueFloat:0,360 }
 `,
      'C:"OO",3,2 C:"OO",4,3 C:"OP",4,1,"Lcl Rotation" C:"OP",5,4,"d|X"',
    ),
  ]) {
    await assert.rejects(convert(text), /could not convert part.fbx/);
    assert.ok(!fs.existsSync(output));
  }
});

test("VOX keeps every split edge paired and every corner on the grid", async (t) => {
  const { convert } = files(t, "vox");
  const { document: d, binary } = await convert(
    vox(
      chunk("SIZE", ints(2, 2, 1)),
      chunk("XYZI", join(ints(3), Buffer.from([0, 0, 0, 3, 1, 0, 0, 3, 0, 1, 0, 3]))),
    ),
  );
  const p = d.meshes[0].primitives[0];
  const offset = (a: number) =>
    binary.byteOffset + d.bufferViews[d.accessors[a].bufferView].byteOffset;
  const positions = new Float32Array(
    binary.buffer,
    offset(p.attributes.POSITION),
    3 * d.accessors[p.attributes.POSITION].count,
  );
  const indices = new Uint32Array(binary.buffer, offset(p.indices), d.accessors[p.indices].count);
  assert.ok(positions.every((n) => Number.isInteger(n * 16)));
  const point = (i: number) => positions.slice(indices[i] * 3, indices[i] * 3 + 3).join(",");
  const edges = new Set<string>();
  for (let i = 0; i < indices.length; i++) {
    const a = point(i),
      b = point(i % 3 === 2 ? i - 2 : i + 1);
    assert.notEqual(a, b);
    if (!edges.delete(b + "/" + a)) edges.add(a + "/" + b);
  }
  assert.equal(edges.size, 0);
});

test("FBX interpolates between two negative blend shapes on the same channel", async (t) => {
  const { convert } = files(t, "fbx");
  const { document } = await convert(
    fbx(
      `
 Model:1,"Model::Panel","Mesh" {}
 Geometry:2,"Geometry::Panel","Mesh" { ${triangle} }
 Deformer:3,"Deformer::Face","BlendShape" {}
 Deformer:4,"SubDeformer::Turn","BlendShapeChannel" { FullWeights: -100,-50,100 DeformPercent: -75 }
 Geometry:5,"Geometry::Left","Shape" { Indexes: 1 Vertices: -100,0,0 }
 Geometry:6,"Geometry::Middle","Shape" { Indexes: 1 Vertices: -10,0,0 }
 Geometry:7,"Geometry::Right","Shape" { Indexes: 1 Vertices: 100,0,0 }
 `,
      'C:"OO",2,1 C:"OO",3,2 C:"OO",4,3 C:"OO",5,4 C:"OO",6,4 C:"OO",7,4',
    ),
  );
  assert.deepEqual(document.meshes[0].weights, [0.5, 0.5, 0]);
});

test("FBX 6.1 can place a texture on each face without separate materials", async (t) => {
  const { source, convert } = files(t, "fbx");
  const png = encodePng(Uint8Array.of(255, 255, 255, 255), { width: 1, height: 1 });
  fs.writeFileSync(path.join(path.dirname(source), "face.png"), png);
  const { document, result } = await convert(`FBXHeaderExtension: { FBXVersion: 6100 }
 Objects: {
 Model:"Model::Flag","Mesh" {
 Vertices: 0,0,0,1,0,0,0,1,0,1,1,0 PolygonVertexIndex: 0,1,-3,1,3,-3
 LayerElementTexture:0 { MappingInformationType:"ByPolygon" TextureId: 0,1 }
 }
 Texture:"Texture::Face","" { RelativeFilename:"face.png" }
 Texture:"Texture::Back","" { RelativeFilename:"lost.png" }
 }
 Connections: { Connect:"OO","Texture::Face","Model::Flag" Connect:"OO","Texture::Back","Model::Flag" }`);
  assert.deepEqual(result.missingTextures, ["lost.png"]);
  assert.equal(document.meshes[0].primitives.length, 2);
  assert.equal(document.materials[0].pbrMetallicRoughness.baseColorTexture.index, 0);
});

test("FBX honours the alternate time base declared in header 1004", async (t) => {
  const { convert } = files(t, "fbx");
  const data = fbx(
    `Model:1,"Model::Arm","Mesh" { ${triangle} }
 AnimationStack:2,"AnimStack::Raise","" {}
 AnimationLayer:3,"AnimLayer::Base","" {}
 AnimationCurveNode:4,"AnimCurveNode::T","" {}
 AnimationCurve:5,"AnimCurve::","" { KeyTime:0,141120000 KeyValueFloat:0,100 }`,
    'C:"OO",3,2 C:"OO",4,3 C:"OP",4,1,"Lcl Translation" C:"OP",5,4,"d|Y"',
  );
  const { document } = await convert(
    data.replace(
      "FBXVersion: 7500",
      "FBXHeaderVersion: 1004 FBXVersion: 7700 OtherFlags: { TCDefinition: 0 }",
    ),
  );
  assert.deepEqual(document.accessors[document.animations[0].samplers[0].input].max, [1]);
});

test("FBX samples the new value at a step even when its time rounds down to float32", async (t) => {
  const { convert } = files(t, "fbx");
  const { document: d, binary } = await convert(
    fbx(
      `Model:1,"Model::Panel","Mesh" { ${triangle} }
 AnimationStack:2,"AnimStack::Snap","" {}
 AnimationLayer:3,"AnimLayer::Base","" {}
 AnimationCurveNode:4,"AnimCurveNode::T","" {}
 AnimationCurve:5,"AnimCurve::","" {
 KeyTime:0,53883851000,92372316000 KeyValueFloat:0,10,20 KeyAttrFlags:2,4,4
 }`,
      'C:"OO",2,1 C:"OO",3,2 C:"OO",4,3 C:"OP",4,1,"Lcl Translation" C:"OP",5,4,"d|X"',
    ),
  );
  const sampler = d.animations[0].samplers[0];
  const floats = (id: number) => {
    const v = d.bufferViews[d.accessors[id].bufferView];
    return new Float32Array(binary.buffer, binary.byteOffset + v.byteOffset, v.byteLength / 4);
  };
  const key = floats(sampler.input).indexOf(Math.fround(7 / 6));
  assert.equal(floats(sampler.output)[key * 3], 10);
});

test("FBX adds scale channels to the base layer when the layer requests additive scale", async (t) => {
  const { convert } = files(t, "fbx");
  const { document: d, binary } = await convert(
    fbx(
      `Model:1,"Model::Panel","Mesh" { ${triangle} }
 AnimationStack:2,"AnimStack::Grow","" {}
 AnimationLayer:3,"AnimLayer::Base","" {}
 AnimationCurveNode:4,"AnimCurveNode::S","" { Properties70: { P:"d|X","Number","","",2 } }
 AnimationLayer:5,"AnimLayer::Top","" { Properties70: { P:"ScaleAccumulationMode","enum","","",1 } }
 AnimationCurveNode:6,"AnimCurveNode::S","" {}
 AnimationCurve:7,"AnimCurve::","" { KeyTime:0,46186158000 KeyValueFloat:0,3 }`,
      'C:"OO",2,1 C:"OO",3,2 C:"OO",4,3 C:"OP",4,1,"Lcl Scaling" C:"OO",5,2 C:"OO",6,5 C:"OP",6,1,"Lcl Scaling" C:"OP",7,6,"d|X"',
    ),
  );
  const sampler = d.animations[0].samplers[2],
    v = d.bufferViews[d.accessors[sampler.output].bufferView];
  const values = new Float32Array(
    binary.buffer,
    binary.byteOffset + v.byteOffset,
    v.byteLength / 4,
  );
  assert.equal(values[0], 2);
  assert.equal(values.at(-3), 5);
});
