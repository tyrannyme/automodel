import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { unzipSync } from "fflate";
import { glb, png } from "../../tests/glb-builder.ts";
import { inspectGlbComplexity } from "../shared/glb-complexity.ts";
import { parseGlb, writeGlb } from "../shared/glb.ts";
import { convertFbxBatch, convertModelFile } from "./model-convert.ts";
import {
  addModel,
  addRevision,
  createPack,
  getPack,
  importConverted,
  makeFbxCopies,
  prepareStorePack,
  setScene,
  updateModel,
  updatePack,
} from "./store.ts";
import { planStorePack } from "../shared/store-pack.ts";
import { writeStorePack } from "./store-pack.ts";

// The textured lantern, a single palette-textured mesh.
const fixture = fs.readFileSync(new URL("../../fixtures/lantern.glb", import.meta.url));
// The study copy references colormap.png beside it instead of embedding it.
const externalTexture = new URL("../../fixtures/studies/cart.glb", import.meta.url);
const critter = new URL("../../fixtures/jointed-critter.glb", import.meta.url);
const worm = new URL("../../fixtures/skinned-worm.glb", import.meta.url);
const expressiveHead = new URL("../../fixtures/expressive-head.glb", import.meta.url);
const mushroom = new URL("../../fixtures/voxel-mushroom.vox", import.meta.url);
let directory: string;
let previous: string | undefined;

beforeEach(() => {
  previous = process.env.CATKIT_DATA_DIR;
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "catkit-convert-test-"));
  process.env.CATKIT_DATA_DIR = directory;
});

afterEach(() => {
  if (previous === undefined) delete process.env.CATKIT_DATA_DIR;
  else process.env.CATKIT_DATA_DIR = previous;
  fs.rmSync(directory, { recursive: true, force: true });
});

test("FBX copies in a release round-trip through import with scale and textures intact", async () => {
  const pack = createPack("FBX release");
  const lantern = addModel(pack.id, "Lantern");
  addRevision(pack.id, lantern.id, fixture, "import", "Kenney lantern");
  updateModel(pack.id, lantern.id, { status: "ready" });
  updatePack(pack.id, { license: "CC0" });
  const scene = getPack(pack.id).scenes[0]!;
  const objects = [
    { id: "lantern-1", modelId: lantern.id, position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 },
  ] satisfies typeof scene.objects;
  setScene(pack.id, { ...scene, objects });
  const revision = getPack(pack.id).models[0]!.revisions[0]!;
  // The turnaround is rendered by the renderer; a stand-in does here.
  fs.writeFileSync(
    path.join(directory, "packs", pack.id, revision.path.replace(/\.glb$/, ".turnaround.png")),
    "PNG",
  );

  // The release converts the missing FBX copy.
  await makeFbxCopies(pack.id, planStorePack(getPack(pack.id)).pieces, async () => {});
  const { files, pieces } = await prepareStorePack(
    pack.id,
    { glb: fixture, picture: Buffer.from([0x89, 0x50]) },
    "1.0",
  );
  const destination = path.join(directory, "FbxRelease_v1.0.zip");
  await writeStorePack(files, pieces, destination);
  const fbx = unzipSync(fs.readFileSync(destination))["FBX/lantern.fbx"]!;
  assert.equal(Buffer.from(fbx.subarray(0, 18)).toString(), "Kaydara FBX Binary");

  const fbxFile = path.join(directory, "lantern.fbx");
  fs.writeFileSync(fbxFile, fbx);
  const { pack: imported, missingTextures } = await importConverted(
    pack.id,
    null,
    "Lantern FBX",
    fbxFile,
  );
  assert.deepEqual(missingTextures, []);
  const model = imported.models.find((item) => item.name === "Lantern FBX")!;
  assert.equal(model.revisions[0]!.note, "Imported FBX");
  const roundTrip = inspectGlbComplexity(
    fs.readFileSync(path.join(directory, "packs", pack.id, model.revisions[0]!.path)),
  );
  const original = inspectGlbComplexity(fixture);
  assert.equal(roundTrip.triangles, original.triangles);
  assert.equal(roundTrip.images, 1);
  roundTrip.dimensions!.forEach((size, axis) =>
    assert.ok(Math.abs(size - original.dimensions![axis]!) < 1e-3, `axis ${axis}: ${size}`),
  );
});

/** The bytes of each material's colour, glow and normal texture. */
function texturesOf(glb: Uint8Array) {
  const { document, binary } = parseGlb(glb) as {
    document: Record<string, any>;
    binary: Uint8Array;
  };
  const bytes = (texture?: { index: number }) => {
    if (!texture) return undefined;
    const image = document.images[document.textures[texture.index].source];
    const { byteOffset = 0, byteLength } = document.bufferViews[image.bufferView];
    return Buffer.from(binary.subarray(byteOffset, byteOffset + byteLength)).toString("base64");
  };
  return Object.fromEntries(
    document.materials.map(({ name, ...material }: any) => [
      name,
      {
        colour: bytes(material.pbrMetallicRoughness?.baseColorTexture),
        glow: bytes(material.emissiveTexture),
        normal: bytes(material.normalTexture),
      },
    ]),
  );
}

type Texture = { name: string; color: number[]; texCoord?: number; tiled?: boolean };

/** Boxes side by side, each of one material, with a UV map from 0 to 1 and one from 0 to 0.5. */
function boxes(
  materials: Record<string, Partial<Record<"colour" | "wear" | "glow" | "normal", Texture>>>,
): Uint8Array {
  const parts: Buffer[] = [];
  const bufferViews: object[] = [];
  const view = (bytes: Buffer) => {
    const byteOffset = parts.reduce((sum, part) => sum + part.length, 0);
    parts.push(Buffer.concat([bytes], Math.ceil(bytes.length / 4) * 4));
    return bufferViews.push({ buffer: 0, byteOffset, byteLength: bytes.length }) - 1;
  };
  const accessors: object[] = [];
  const floats = (values: number[], type: "VEC2" | "VEC3", more = {}) =>
    accessors.push({
      bufferView: view(Buffer.from(new Float32Array(values).buffer)),
      componentType: 5126,
      count: values.length / (type === "VEC2" ? 2 : 3),
      type,
      ...more,
    }) - 1;
  const images: object[] = [];
  const texture = ({ name, color, texCoord = 0, tiled }: Texture) => {
    const pixels = Uint8Array.from({ length: 256 }, (_, at) => color[at % 4]!);
    const index = images.push({ name, mimeType: "image/png", bufferView: view(png(8, 8, pixels)) });
    const extensions = tiled && {
      KHR_texture_transform: { scale: [4, 4], offset: [0.25, 0] },
    };
    return { index: index - 1, texCoord, ...(extensions && { extensions }) };
  };
  const names = Object.keys(materials);
  const document = {
    asset: { version: "2.0" },
    extensionsUsed: ["KHR_texture_transform"],
    scene: 0,
    scenes: [{ nodes: names.map((_, at) => at) }],
    nodes: names.map((name, at) => ({ name: `${name} box`, mesh: at })),
    meshes: names.map((name, material) => ({
      name,
      primitives: [
        {
          material,
          attributes: {
            POSITION: floats(
              [0, 0, 0, 1, 0, 0, 0, 1, 0].map((x, at) => (at % 3 ? x : x + material * 2)),
              "VEC3",
              { min: [material * 2, 0, 0], max: [material * 2 + 1, 1, 0] },
            ),
            NORMAL: floats([0, 0, 1, 0, 0, 1, 0, 0, 1], "VEC3"),
            TEXCOORD_0: floats([0, 0, 1, 0, 0, 1], "VEC2"),
            TEXCOORD_1: floats([0, 0, 0.5, 0, 0, 0.5], "VEC2"),
          },
        },
      ],
    })),
    materials: Object.entries(materials).map(([name, { colour, wear, glow, normal }]) => ({
      name,
      pbrMetallicRoughness: {
        ...(colour && { baseColorTexture: texture(colour) }),
        ...(wear && { metallicRoughnessTexture: texture(wear) }),
      },
      ...(glow && { emissiveFactor: [1, 1, 1], emissiveTexture: texture(glow) }),
      ...(normal && { normalTexture: texture(normal) }),
    })),
    images,
    get textures() {
      return images.map((_, source) => ({ source }));
    },
    accessors,
    bufferViews,
    buffers: [{ byteLength: parts.reduce((sum, part) => sum + part.length, 0) }],
  };
  return glb(document, Buffer.concat(parts));
}

test("an FBX keeps textures on their own materials and uses their chosen UVs", async () => {
  const there = async (name: string, bytes: Uint8Array) => {
    const [from, fbx, back] = [".glb", ".fbx", "-back.glb"].map((end) =>
      path.join(directory, `${name}${end}`),
    );
    fs.writeFileSync(from!, bytes);
    const { leftOut } = await convertModelFile(from!, fbx!);
    assert.ok(!fs.readFileSync(fbx!).includes("catkit-convert-"), "It names its folder.");
    await convertModelFile(fbx!, back!);
    return { leftOut, back: fs.readFileSync(back!) };
  };
  const red = { colour: { name: "Paint", color: [255, 0, 0, 255] } };
  // The same name but for its case is the same file on Windows and macOS.
  const green = { colour: { name: "paint", color: [0, 255, 0, 255] } };
  const lamp = {
    colour: { name: "Lamp/paint", color: [0, 0, 255, 255] },
    glow: { name: "Glow", color: [255, 255, 0, 255] },
    normal: { name: "Bumps", color: [128, 128, 255, 255] },
    wear: { name: "Wear", color: [0, 77, 0, 255] },
  };
  for (const [name, materials] of [
    ["paints", { Red: red, Green: green }],
    ["lamp", { Red: red, Green: green, Lamp: lamp }],
  ] as const) {
    const made = boxes(materials);
    const { leftOut, back } = await there(name, made);
    assert.deepEqual(leftOut, "Lamp" in materials ? ["Lamp: metallic, roughness"] : []);
    const textures = texturesOf(made);
    assert.deepEqual(texturesOf(back), textures);
    assert.notEqual(textures.Red!.colour, textures.Green!.colour);
  }

  const { leftOut, back } = await there(
    "uvs",
    boxes({
      Label: { colour: { name: "Label", color: [255, 0, 0, 255], texCoord: 1 } },
      Tiles: {
        colour: { name: "Tiles", color: [0, 255, 0, 255], texCoord: 1, tiled: true },
        // The dents use the first map, unlike their material's colour.
        normal: { name: "Dents", color: [128, 128, 255, 255], tiled: true },
      },
    }),
  );
  assert.deepEqual(leftOut, ["Tiles: Normal, on other UVs than its colour"]);
  const { document, binary } = parseGlb(back) as { document: Record<string, any>; binary: Buffer };
  const widest = (material: string) => {
    const at = document.materials.findIndex(({ name }: { name: string }) => name === material);
    const [primitive] = document.meshes
      .flatMap(({ primitives }: any) => primitives)
      .filter((item: any) => item.material === at);
    const { texCoord = 0 } = document.materials[at].pbrMetallicRoughness.baseColorTexture;
    const {
      bufferView,
      byteOffset = 0,
      count,
    } = document.accessors[primitive.attributes[`TEXCOORD_${texCoord}`]];
    const start = (document.bufferViews[bufferView].byteOffset ?? 0) + byteOffset;
    const across = Array.from({ length: count }, (_, k) => binary.readFloatLE(start + k * 8));
    return [Math.min(...across), Math.max(...across)];
  };
  assert.deepEqual(widest("Label"), [0, 0.5]);
  assert.deepEqual(widest("Tiles"), [0.25, 2.25]);
});

test("FBX import rejects unreadable files without creating a model", async () => {
  const pack = createPack("FBX errors");
  const broken = path.join(directory, "broken.fbx");
  fs.writeFileSync(broken, "not an fbx");
  await assert.rejects(
    importConverted(pack.id, null, "Broken", broken),
    /could not convert broken\.fbx/,
  );
  await assert.rejects(
    importConverted(pack.id, null, "Wrong", path.join(directory)),
    /Choose an FBX/,
  );
  assert.equal(getPack(pack.id).models.length, 0);
});

test("VOX import builds one voxel mesh and keeps the .vox beside it", async () => {
  const pack = createPack("VOX import");
  const vox = fileURLToPath(mushroom);
  const { pack: imported, missingTextures } = await importConverted(pack.id, null, "Mushroom", vox);
  assert.deepEqual(missingTextures, []);
  const revision = imported.models[0]!.revisions[0]!;
  assert.equal(revision.note, "Imported VOX · 12×12×14 voxels · 6 colours");
  assert.equal(revision.voxPath, revision.path.replace(/\.glb$/, ".vox"));
  const saved = path.join(directory, "packs", pack.id);
  assert.deepEqual(fs.readFileSync(path.join(saved, revision.voxPath!)), fs.readFileSync(vox));
  // 1/16 m voxels standing on the origin, one palette strip texture.
  const glb = inspectGlbComplexity(fs.readFileSync(path.join(saved, revision.path)));
  assert.deepEqual(
    glb.dimensions!.map((size) => Math.round(size * 16)),
    [12, 14, 12],
  );
  assert.equal(glb.images, 1);

  const broken = path.join(directory, "broken.vox");
  fs.writeFileSync(broken, "not a vox");
  await assert.rejects(
    importConverted(pack.id, null, "Broken", broken),
    /could not convert broken\.vox: Not a MagicaVoxel/,
  );
  assert.equal(getPack(pack.id).models.length, 1);
});

/** The lantern with a clip that slides its first node, an object rather than a rig joint. */
function slidingLantern(generator?: string): Buffer {
  const { document, binary } = parseGlb(fixture) as {
    document: {
      asset: { generator?: string };
      animations?: object[];
      accessors: object[];
      bufferViews: object[];
      buffers: Array<{ byteLength: number }>;
    };
    binary: Uint8Array;
  };
  const keys = Buffer.from(new Float32Array([0, 1, 0, 0, 0, 0, 0.5, 0]).buffer);
  const offset = binary.length;
  document.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: keys.length });
  const view = document.bufferViews.length - 1;
  document.accessors.push(
    { bufferView: view, componentType: 5126, count: 2, type: "SCALAR", min: [0], max: [1] },
    { bufferView: view, byteOffset: 8, componentType: 5126, count: 2, type: "VEC3" },
  );
  const input = document.accessors.length - 2;
  document.animations = [
    {
      name: "slide",
      samplers: [{ input, output: input + 1 }],
      channels: [{ sampler: 0, target: { node: 0, path: "translation" } }],
    },
  ];
  if (generator) document.asset.generator = generator;
  document.buffers[0]!.byteLength = offset + keys.length;
  const json = Buffer.from(JSON.stringify(document));
  const chunk = (bytes: Buffer, kind: string, pad: string) => {
    const padded = Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4, pad)]);
    const header = Buffer.alloc(8);
    header.writeUInt32LE(padded.length, 0);
    header.write(kind, 4, "latin1");
    return Buffer.concat([header, padded]);
  };
  const body = Buffer.concat([
    chunk(json, "JSON", " "),
    chunk(Buffer.concat([Buffer.from(binary), keys]), "BIN\0", "\0"),
  ]);
  const header = Buffer.alloc(12);
  header.write("glTF", 0, "latin1");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + body.length, 8);
  return Buffer.concat([header, body]);
}

test("a jointed model's FBX has one take per clip", async () => {
  const fbx = path.join(directory, "critter.fbx");
  const { clips } = await convertModelFile(fileURLToPath(critter), fbx);
  assert.deepEqual(clips, ["die", "hit", "walk"]);
  assert.equal(fs.readFileSync(fbx).subarray(0, 18).toString(), "Kaydara FBX Binary");
});

test("a skinned model's FBX has one take per clip", async () => {
  const fbx = path.join(directory, "worm.fbx");
  const { clips } = await convertModelFile(fileURLToPath(worm), fbx);
  assert.deepEqual(clips, ["die", "sway"]);
});

test("an FBX keeps clips that only key expressions, as takes", async () => {
  const fbx = path.join(directory, "head.fbx");
  const { clips } = await convertModelFile(fileURLToPath(expressiveHead), fbx);
  assert.deepEqual(clips, ["blink", "grin", "nod", "talk"]);
});

function brokenClip() {
  const { document, binary } = parseGlb(slidingLantern());
  const model = document as { animations: { channels: { target: { path: string } }[] }[] };
  model.animations[0]!.channels[0]!.target.path = "weights";
  return writeGlb(document, binary);
}

test("a clip that has no target names the part and leaves no FBX", async () => {
  const glb = path.join(directory, "sliding.glb");
  const fbx = path.join(directory, "sliding.fbx");
  fs.writeFileSync(glb, brokenClip());
  await assert.rejects(
    convertModelFile(glb, fbx),
    /slide, lantern weights: The mesh has no morph targets/,
  );
  assert.equal(fs.existsSync(fbx), false);
});

test("a clip can move a part without an armature", async () => {
  const glb = path.join(directory, "sliding.glb");
  fs.writeFileSync(glb, slidingLantern());
  const result = await convertModelFile(glb, path.join(directory, "out.fbx"));
  assert.deepEqual(result.clips, ["slide"]);
});

test("clips that move the parts of a model from Flesh become takes", async () => {
  const glb = path.join(directory, "flesh.glb");
  const made = slidingLantern("flesh");
  fs.writeFileSync(glb, made);
  const { clips } = await convertModelFile(glb, path.join(directory, "flesh.fbx"));
  assert.deepEqual(clips, ["slide"]);
  await convertFbxBatch([glb], (_index, original, fbx) => {
    assert.deepEqual(original, made);
    assert.ok(fbx.includes("slide"));
  });
});

test("a batch stops at the first bad clip and saves the preceding copies", async () => {
  const sliding = path.join(directory, "sliding.glb");
  fs.writeFileSync(sliding, brokenClip());
  const sources = [fileURLToPath(critter), fileURLToPath(worm), sliding];
  const saved: number[] = [];
  await assert.rejects(
    convertFbxBatch(sources, (index, glb, fbx) => {
      assert.deepEqual(glb, fs.readFileSync(sources[index]!));
      assert.equal(fbx.subarray(0, 18).toString(), "Kaydara FBX Binary");
      saved.push(index);
    }),
    /sliding.glb: slide, lantern weights/,
  );
  assert.deepEqual(saved, [0, 1]);
});

test("a file that appears while CatKit converts a model stays", async () => {
  const input = path.join(directory, "lantern.glb");
  const output = path.join(directory, "lantern.fbx");
  fs.copyFileSync(new URL("../../fixtures/lantern.glb", import.meta.url), input);
  const converting = convertModelFile(input, output);
  fs.writeFileSync(output, "yours");
  await assert.rejects(converting, { code: "conflict", message: /already exists/ });
  assert.equal(fs.readFileSync(output, "utf8"), "yours");
});

test("a glTF brings its buffers and pictures, but none from outside its folder", async () => {
  const { document, binary } = parseGlb(
    fs.readFileSync(new URL("../../fixtures/cart.glb", import.meta.url)),
  ) as { document: any; binary: Uint8Array };
  const shop = path.join(directory, "gltf", "shop");
  fs.mkdirSync(path.join(shop, "maps"), { recursive: true });
  const view = document.bufferViews[document.images[0].bufferView];
  const start = view.byteOffset ?? 0;
  const picture = Buffer.from(binary.subarray(start, start + view.byteLength));
  fs.writeFileSync(path.join(shop, "shop parts.bin"), binary);
  fs.writeFileSync(path.join(shop, "maps", "wood.png"), picture);
  fs.writeFileSync(path.join(shop, "..", "secret.png"), picture);
  fs.symlinkSync(path.join(shop, "..", "secret.png"), path.join(shop, "link.png"));
  document.buffers[0].uri = "shop%20parts.bin";
  const convert = async (uri: string) => {
    document.images[0] = { uri };
    fs.writeFileSync(path.join(shop, "cart.gltf"), JSON.stringify(document));
    const output = path.join(directory, "gltf.glb");
    const { missingTextures } = await convertModelFile(path.join(shop, "cart.gltf"), output, true);
    const made = parseGlb(fs.readFileSync(output)) as { document: any; binary: Uint8Array };
    const held = made.document.bufferViews[made.document.images[0].bufferView];
    return { missingTextures, bytes: held.byteLength };
  };
  assert.deepEqual(await convert("maps/wood.png"), { missingTextures: [], bytes: picture.length });
  for (const uri of ["../secret.png", path.join(shop, "..", "secret.png"), "link.png"]) {
    const { missingTextures, bytes } = await convert(uri);
    assert.deepEqual(missingTextures, [path.basename(uri)]);
    assert.ok(bytes < 100, uri);
  }
  document.buffers[0].uri = "../gone.bin";
  await assert.rejects(convert("maps/wood.png"), /gone\.bin isn't beside it/);
});

test("a GLB that points at another file is refused", async () => {
  const glb = path.join(directory, "cart.glb");
  fs.copyFileSync(externalTexture, glb);
  await assert.rejects(
    convertModelFile(glb, path.join(directory, "cart.fbx")),
    /cart\.glb points at files outside itself: .*colormap\.png/,
  );
});
