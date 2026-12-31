/**
 * Writes `fixtures/format/`, the example that docs/format describes: a user data folder whose
 * library has a pack with every field in use and one as older versions of CatKit left it.
 *
 *   node scripts/format-fixture.ts
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { effectText } from "../src/shared/effects.ts";
import { glb, png } from "../tests/glb-builder.ts";
import { tinyHdr } from "../tests/hdri-fixture.ts";

const root = path.join(import.meta.dirname, "../fixtures/format");
const time = (minute: number) => new Date(Date.UTC(2026, 0, 2, 3, minute)).toISOString();
/** A UUID that says what it stands for: the pack, the kind of item and its number. */
const id = (pack: number, kind: number, item = 1) => {
  const digits = (value: number, length: number) => String(value).padStart(length, "0");
  return `${digits(pack, 8)}-${digits(kind, 4)}-4000-8000-${digits(item, 12)}`;
};
const sha = (contents: Uint8Array | string) => createHash("sha256").update(contents).digest("hex");
const dot = (r: number, g: number, b: number) =>
  png(2, 1, new Uint8Array([r, g, b, 255, b, g, r, 255]));
const webp = Buffer.from("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==", "base64");
const gif = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

function write(file: string, contents: Uint8Array | string): void {
  const target = path.join(root, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, contents);
}
const writeRecord = (file: string, value: unknown) =>
  write(file, `${JSON.stringify(value, null, 1)}\n`);

/**
 * A box with its base at the origin, once for each name. A name such as `socket_top` is an
 * empty node at the top of the first box, and the clip turns that box.
 */
function box(names: string[], size: [number, number, number], color: number[], clip?: string) {
  const [x, y, z] = [size[0] / 2, size[1], size[2] / 2];
  const corners = [
    [-x, 0, -z],
    [x, 0, -z],
    [x, y, -z],
    [-x, y, -z],
    [-x, 0, z],
    [x, 0, z],
    [x, y, z],
    [-x, y, z],
  ].flat();
  const faces = [
    0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5, 3, 7, 6, 3, 6, 2, 0, 1,
    5, 0, 5, 4,
  ];
  const parts = [
    Buffer.from(new Float32Array(corners).buffer),
    Buffer.from(new Uint16Array(faces).buffer),
    Buffer.from(new Float32Array([0, 1]).buffer),
    Buffer.from(new Float32Array([0, 0, 0, 1, 0, Math.SQRT1_2, 0, Math.SQRT1_2]).buffer),
  ].slice(0, clip ? 4 : 2);
  let offset = 0;
  const bufferViews = parts.map(({ length }) => {
    const view = { buffer: 0, byteOffset: offset, byteLength: length };
    offset += length;
    return view;
  });
  const FLOAT = 5126;
  const isSpot = (name: string) => name.startsWith("socket_");
  const spots = names.flatMap((name, index) => (isSpot(name) ? index : []));
  return glb(
    {
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: names.flatMap((name, index) => (isSpot(name) ? [] : index)) }],
      nodes: names.map((name, index) =>
        isSpot(name)
          ? { name, translation: [0, y, 0] }
          : { name, mesh: 0, ...(index === 0 && spots.length && { children: spots }) },
      ),
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
      materials: [{ name: "Paint", pbrMetallicRoughness: { baseColorFactor: [...color, 1] } }],
      accessors: [
        {
          bufferView: 0,
          componentType: FLOAT,
          count: 8,
          type: "VEC3",
          min: [-x, 0, -z],
          max: [x, y, z],
        },
        { bufferView: 1, componentType: 5123, count: 36, type: "SCALAR" },
        ...(clip
          ? [
              { bufferView: 2, componentType: FLOAT, count: 2, type: "SCALAR", min: [0], max: [1] },
              { bufferView: 3, componentType: FLOAT, count: 2, type: "VEC4" },
            ]
          : []),
      ],
      ...(clip && {
        animations: [
          {
            name: clip,
            samplers: [{ input: 2, output: 3 }],
            channels: [{ sampler: 0, target: { node: 0, path: "rotation" } }],
          },
        ],
      }),
      bufferViews,
      buffers: [{ byteLength: offset }],
    },
    Buffer.concat(parts),
  );
}

/** One voxel in a MagicaVoxel file. */
function vox(): Buffer {
  const chunk = (name: string, body: number[], children = Buffer.alloc(0)) => {
    const head = Buffer.alloc(12);
    head.write(name);
    head.writeUInt32LE(body.length, 4);
    head.writeUInt32LE(children.length, 8);
    return Buffer.concat([head, Buffer.from(body), children]);
  };
  const size = chunk("SIZE", [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
  const cells = chunk("XYZI", [1, 0, 0, 0, 0, 0, 0, 1]);
  return Buffer.concat([
    Buffer.from("VOX "),
    Buffer.from([150, 0, 0, 0]),
    chunk("MAIN", [], Buffer.concat([size, cells])),
  ]);
}

function pdf(): string {
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 72 72]>>",
  ];
  let text = "%PDF-1.4\n";
  const starts = objects.map((object, index) => {
    const start = text.length;
    text += `${index + 1} 0 obj${object}endobj\n`;
    return `${String(start).padStart(10, "0")} 00000 n \n`;
  });
  return `${text}xref\n0 4\n0000000000 65535 f \n${starts.join("")}trailer<</Size 4/Root 1 0 R>>\nstartxref\n${text.length}\n%%EOF\n`;
}

const polyhaven = (asset: string, name: string, type: "textures" | "hdris") => ({
  id: asset,
  name,
  type,
  url: `https://polyhaven.com/a/${asset}`,
  authors: ["An Author"],
  license: "CC0-1.0",
  resolution: "1k",
});
const provenance = {
  author: "An Author",
  license: "CC0-1.0",
  sourceUrl: "https://example.com/thing",
};

function everyField(): void {
  const pack = id(1, 0);
  const folder = `packs-data/packs/${pack}`;
  const [door, tile, person] = [1, 2, 3].map((item) => id(1, 1, item)) as [string, string, string];
  const [first, second, tileVersion] = [1, 2, 3].map((item) => id(1, 2, item)) as [
    string,
    string,
    string,
  ];
  const [scene, yard] = [id(1, 3, 1), id(1, 3, 2)];
  const gardener = id(1, 2, 9);
  const [frame, lamp] = [id(1, 4, 1), id(1, 4, 2)];
  const [palette, reference, own, markdown, manual] = [
    id(1, 5),
    id(1, 6, 1),
    id(1, 6, 2),
    id(1, 7, 1),
    id(1, 7, 2),
  ];
  const [shot, light, spot, dust, group] = [
    id(1, 8),
    id(1, 9, 1),
    id(1, 9, 2),
    id(1, 10),
    id(1, 11),
  ];
  const captures = [1, 2].map((item) => `captures/${id(1, 12, item)}.png`) as [string, string];
  const film = `films/${id(1, 13)}.gif`;

  const doorGlb = box(["Leaf", "Frame", "socket_lamp"], [1, 2, 0.2], [0.4, 0.2, 0.1], "open");
  const tileGlb = box(["Tile", "socket_top"], [2, 0.1, 2], [0.3, 0.6, 0.2]);
  const module = "export const plank = 0.2;\n";
  const modulePath = `modules/planks/${sha(module).slice(0, 12)}.ts`;
  const sky = tinyHdr({ width: 8, height: 4, sun: [5, 3] });
  const skyPath = `environments/little-sky-${sha(sky).slice(0, 8)}.hdr`;
  const table = effectText({
    format: "particle-effects",
    version: 1,
    kinds: {
      spark: { shape: "streak", colors: ["FFFAD0", "tint"], life: [10, 20], radius: [30, 4] },
    },
    effects: { burst: { emit: [{ kind: "spark", count: 12 }] } },
  });
  const tableVersion = sha(table).slice(0, 16);
  const text = "# Style\n\nThick planks.\n";

  write(`${folder}/models/${door}/${first}.glb`, doorGlb);
  write(`${folder}/models/${door}/${second}.glb`, doorGlb);
  write(`${folder}/models/${door}/${second}.ts`, 'import { plank } from "planks";\nplank;\n');
  write(`${folder}/models/${door}/${second}.turnaround.png`, dot(90, 60, 30));
  write(`${folder}/models/${door}/references/${own}.webp`, webp);
  write(`${folder}/models/${tile}/${tileVersion}.glb`, tileGlb);
  write(`${folder}/models/${tile}/${tileVersion}.vox`, vox());
  write(
    `${folder}/models/${person}/${gardener}.glb`,
    box(["Body"], [0.5, 1.8, 0.3], [0.3, 0.4, 0.7]),
  );
  write(`${folder}/${modulePath}`, module);
  write(`${folder}/${skyPath}`, sky);
  write(`${folder}/${skyPath.replace(/hdr$/, "png")}`, dot(120, 160, 220));
  write(`${folder}/effects/sparks.fx.json`, table);
  write(`${folder}/effects/versions/sparks/${tableVersion}.fx.json`, table);
  write(`${folder}/references/${reference}.png`, dot(200, 180, 120));
  write(`${folder}/documents/${markdown}/source.md`, text);
  write(`${folder}/documents/${markdown}/text.json`, JSON.stringify([text]));
  write(`${folder}/documents/${manual}/source.pdf`, pdf());
  write(`${folder}/documents/${manual}/text.json`, JSON.stringify(["Page one."]));
  write(`${folder}/documents/${manual}/pages/1.webp`, webp);
  for (const [index, capture] of captures.entries())
    write(`${folder}/${capture}`, dot(80 * index, 120, 90));
  write(`${folder}/${film}`, gif);
  write(`${folder}/reviews/${door}/${second}-ready-review.png`, dot(60, 60, 60));
  write(`${folder}/reviews/${door}/${second}-view-wireframe.png`, dot(30, 30, 30));

  const at = (item: number) => ({ createdAt: time(item) });
  write(
    `${folder}/pack.json`,
    JSON.stringify({
      schemaVersion: 1,
      id: pack,
      name: "Every field",
      sample: false,
      createdAt: time(0),
      updatedAt: time(40),
      styleNotes: "Thick planks, soft edges.",
      references: [
        {
          id: reference,
          name: "Planks",
          note: "The grain to copy.",
          path: `references/${reference}.png`,
          ...at(1),
          polyhaven: polyhaven("planks", "Planks", "textures"),
        },
      ],
      models: [
        {
          id: door,
          name: "Door",
          brief: "A garden door that opens.",
          tags: ["wood"],
          status: "ready",
          references: [
            {
              id: own,
              name: "Hinge",
              note: "",
              path: `models/${door}/references/${own}.webp`,
              ...at(2),
            },
          ],
          revisions: [
            {
              id: first,
              path: `models/${door}/${first}.glb`,
              source: "import",
              note: "Imported from door.glb",
              ...at(3),
              polyhaven: [polyhaven("planks", "Planks", "textures")],
            },
            {
              id: second,
              parentRevisionId: first,
              path: `models/${door}/${second}.glb`,
              scriptPath: `models/${door}/${second}.ts`,
              scriptBase: "empty",
              modules: { planks: modulePath },
              paletteId: palette,
              referenceIds: [reference, own],
              jobId: "job-0123456789ab",
              source: "flesh",
              note: "Thicker planks.",
              ...at(4),
            },
          ],
          selectedRevisionId: second,
          folder: "garden/doors",
          role: "deliverable",
          collision: "box",
          provenance,
          triangleBudget: 500,
          acceptance: {
            maxMaterials: 2,
            size: { width: 1, depth: 0.2, height: 2, tolerance: 0.05 },
            requiredParts: ["Leaf", "Frame"],
            mustTouch: [["Leaf", "Frame"]],
            mustNotIntersect: [["Leaf", "Frame*"]],
            allowedGaps: [["Leaf", "Frame"]],
            inwardParts: ["Frame"],
            separateParts: ["socket_lamp"],
            pivot: { x: "min", y: "center", z: "min", reason: "Turns on its hinge" },
          },
          reviews: [
            {
              mode: "blockout",
              revisionId: first,
              verdict: "revise",
              defects: ["The planks are thin."],
              reviewer: "agent, independent",
              at: time(5),
            },
            {
              mode: "ready",
              revisionId: second,
              verdict: "ready",
              defects: [],
              reviewer: "person",
              at: time(6),
              key: sha("key"),
              briefKey: sha("brief"),
              referenceIds: [reference],
            },
          ],
        },
        {
          id: tile,
          name: "Grass tile",
          brief: "",
          tags: [],
          status: "in-progress",
          references: [],
          revisions: [
            {
              id: tileVersion,
              path: `models/${tile}/${tileVersion}.glb`,
              voxPath: `models/${tile}/${tileVersion}.vox`,
              source: "sample",
              note: "",
              ...at(7),
            },
          ],
          selectedRevisionId: tileVersion,
          role: "scene-support",
          acceptance: {
            voxelSize: 0.1,
            edges: { xMin: "grass", xMax: "grass", yMin: "grass", yMax: "path" },
            grid: { x: 2, y: 2, z: 0.1 },
            pivot: { x: "center", y: "center", z: "any", reason: "Tile centre at level zero" },
          },
        },
        {
          id: person,
          name: "Gardener",
          brief: "Waves.",
          tags: [],
          status: "in-progress",
          references: [],
          revisions: [
            {
              id: gardener,
              path: `models/${person}/${gardener}.glb`,
              source: "import",
              note: "",
              ...at(7),
            },
          ],
          selectedRevisionId: gardener,
          acceptance: { skeleton: "humanoid" },
          reviews: [
            {
              mode: "ready",
              revisionId: gardener,
              verdict: "revise",
              defects: ["The mouth is off centre."],
              face: {
                forehead: "clean",
                brow: "clean",
                hairline: "clean",
                eyes: "clean",
                nose: "clean",
                mouth: "off centre",
                ears: "clean",
                neckSeam: "clean",
              },
              reviewer: "agent, independent",
              at: time(8),
            },
          ],
        },
      ],
      scenes: [
        {
          id: scene,
          name: "Garden",
          objects: [
            {
              id: frame,
              modelId: door,
              position: [0, 0, 0],
              rotation: [0, 0.5, 0],
              scale: 1,
              colors: { Paint: { color: "#4a7c59", shadow: "#2f5140", highlight: "#7fb08c" } },
              pose: { clip: "open", seconds: 0.5 },
              groupId: group,
            },
            {
              id: lamp,
              modelId: tile,
              part: "Tile",
              attached: { to: frame, spot: "socket_lamp", with: "socket_top" },
              hidden: true,
              position: [0, 1.975, 0],
              // The door's own turn, the eighth that its pose has it open, and half a turn to face
              // the spot: 0.5 + 5π/4 about Y, as angles in the order X, Y, Z.
              rotation: [-Math.PI, -0.5 - Math.PI / 4, -Math.PI],
              scale: 0.25,
            },
          ],
          groups: [{ id: group, name: "Gate" }],
          background: "sky",
          ground: "none",
          lighting: "warm",
          camera: [3, 2, 4],
          cameraTarget: [0, 1, 0],
          cameraProjection: "orthographic",
          cameraFov: 40,
          cameraViewHeight: 6,
          shots: [
            {
              id: shot,
              name: "Opening",
              width: 640,
              height: 360,
              camera: {
                position: [3, 2, 4],
                target: [0, 1, 0],
                projection: "perspective",
                fov: 35,
                viewHeight: 4,
              },
              film: {
                seconds: 2,
                fps: 30,
                loop: true,
                orbit: 90,
                objects: [
                  { modelId: door, clip: "open" },
                  {
                    objectId: frame,
                    path: [
                      [0, 0, 0],
                      [1, 0, 0],
                      [1, 0, 1],
                    ],
                    closed: true,
                    turn: true,
                  },
                ],
              },
            },
            {
              id: id(1, 8, 2),
              name: "Closer",
              width: 640,
              height: 360,
              camera: {
                position: [3, 2, 4],
                target: [0, 1, 0],
                projection: "perspective",
                fov: 35,
              },
              film: {
                seconds: 1,
                fps: 10,
                cameraKeys: [
                  { at: 0, position: [3, 2, 4], target: [0, 1, 0], fov: 35 },
                  { at: 1, position: [2, 1.5, 3], target: [0, 1, 0] },
                ],
              },
            },
          ],
          environment: {
            backgroundColor: "#dce9ec",
            groundColor: "#8fae7a",
            skyTopColor: "#85bad7",
            skyHorizonColor: "#e8f3f2",
            fogColor: "#dce9ec",
            fogDensity: 0.02,
            sunColor: "#ffe2b8",
            ambientSkyColor: "#ffffff",
            ambientGroundColor: "#c5a982",
            shadowSoftness: 1.5,
            sunAzimuth: 135,
            sunElevation: 30,
            sunIntensity: 2.5,
            ambientIntensity: 1,
            exposure: 1.1,
            clouds: 0.4,
            cloudSeed: 7,
            stars: 0.1,
            hdri: {
              path: skyPath,
              rotation: -45,
              intensity: 0.8,
              background: false,
              blur: 0.2,
              modelView: true,
            },
          },
          terrain: {
            shape: "disc",
            width: 12,
            depth: 10,
            thickness: 0.5,
            center: [0, 1],
            topColor: "#8fae7a",
            sideColor: "#7a5c42",
            hillHeight: 0.4,
            hillScale: 4,
            hillSeed: 3,
          },
          water: {
            shape: "rectangle",
            width: 3,
            depth: 2,
            center: [4, 0],
            level: -0.1,
            color: "#3e8fb0",
            opacity: 0.7,
          },
          particles: [
            {
              id: dust,
              name: "Dust",
              preset: "dust",
              center: [0, 1, 0],
              bounds: [4, 2, 4],
              count: 40,
              color: "#fff0c0",
              size: 0.02,
              speed: 0.2,
              seed: 1,
            },
          ],
          effects: [
            {
              set: "sparks",
              effect: "burst",
              attach: { to: frame, spot: "socket_lamp" },
              size: 500,
              seed: 9,
              amount: 800,
              tint: "ffcc88",
              wind: [500, 0, 0],
            },
            { set: "sparks", effect: "burst", position: [1, 0.5, 1] },
          ],
          lights: [
            {
              id: light,
              name: "Lantern",
              type: "point",
              position: [0, 2, 1],
              color: "#ffd9a0",
              intensity: 12,
              distance: 6,
              decay: 2,
              castShadow: true,
              enabled: false,
            },
            {
              id: spot,
              name: "Beam",
              type: "spot",
              position: [2, 3, 2],
              color: "#ffffff",
              intensity: 35,
              distance: 10,
              decay: 2,
              castShadow: false,
              target: [0, 0, 0],
              angle: 0.5,
              penumbra: 0.4,
            },
          ],
          postprocessing: {
            enabled: true,
            bloomStrength: 0.3,
            bloomThreshold: 1.1,
            bloomRadius: 0.5,
            ambientOcclusion: 0.7,
            aoRadius: 0.3,
            vignette: 0.2,
            saturation: 1.05,
            contrast: 1.02,
            depthOfField: true,
            focusDistance: 5,
            aperture: 0.4,
            maxBlur: 12,
          },
        },
        {
          id: yard,
          name: "Playground",
          objects: [],
          background: "cream",
          ground: "plain",
          lighting: "studio",
          camera: [5.5, 4.5, 7],
        },
      ],
      captures,
      captureNames: { [captures[0]]: "Front of the gate" },
      captureScenes: { [captures[0]]: scene },
      coverCapture: captures[0],
      favorite: true,
      palettes: [
        {
          id: palette,
          name: "Garden",
          colors: [
            { name: "Leaf", color: "#4a7c59", shadow: "#2f5140", highlight: "#7fb08c" },
            { name: "Bark", color: "#7a5c42" },
          ],
          copiedFrom: "Another pack / Garden",
        },
      ],
      triangleBudget: 2000,
      modules: [
        {
          name: "planks",
          path: modulePath,
          updatedAt: time(9),
          copiedFrom: `Another pack / planks ${sha(module).slice(0, 12)}`,
        },
      ],
      effectSets: [
        {
          name: "sparks",
          version: tableVersion,
          effects: ["burst"],
          reviews: { burst: { verdict: "revise", defects: ["Too bright."] } },
        },
      ],
      documents: [
        {
          id: markdown,
          name: "style.md",
          note: "Read it first.",
          kind: "markdown",
          path: `documents/${markdown}/source.md`,
          pageCount: 1,
          ...at(10),
        },
        {
          id: manual,
          name: "manual.pdf",
          note: "",
          kind: "pdf",
          path: `documents/${manual}/source.pdf`,
          pageCount: 1,
          ...at(11),
        },
      ],
      hdris: [
        {
          path: skyPath,
          previewPath: skyPath.replace(/hdr$/, "png"),
          name: "Little sky",
          bytes: sky.length,
          width: 8,
          height: 4,
          scale: 0.75,
          sun: { azimuth: 112.5, elevation: 67.5, color: "#ffe6b3", intensity: 1.5 },
          provenance,
          polyhaven: polyhaven("little_sky", "Little sky", "hdris"),
          ...at(12),
        },
      ],
      workCheckpoint: {
        objective: "Finish the garden.",
        completed: ["Built the door."],
        next: ["Build the gardener."],
        issues: ["The hinge squeaks."],
        updatedAt: time(13),
      },
      notes: [
        { title: "Planks", text: "Use the planks module.", id: id(1, 14), updatedAt: time(14) },
      ],
      license: "CC-BY-4.0",
      releaseNotes: "A small garden.",
      keepPartNames: true,
      releaseFbx: false,
      noTextures: true,
      showcaseSceneId: scene,
      world: { sceneId: scene, shotId: shot, at: [1, 0, 1] },
      films: [{ path: film, name: "Opening", sceneId: scene, shotId: shot, seconds: 2, ...at(15) }],
      releaseHistory: [
        {
          version: "1.0",
          ...at(16),
          fileName: "every-field-1.0.zip",
          path: "/releases/every-field-1.0.zip",
          bytes: 12345,
          sha256: sha("release"),
          pieces: [
            {
              modelId: door,
              name: "Door",
              revisionId: second,
              versionNumber: 2,
              revisionNote: "Thicker planks.",
              collisionSummary: "Box",
              sha256: sha(doorGlb),
            },
          ],
        },
      ],
    }),
  );

  // Two remarks, and a removal with something of every kind.
  const [remark, about] = [id(1, 15, 1), id(1, 15, 2)];
  const camera = { position: [3, 2, 4], target: [0, 1, 0], projection: "orthographic", fov: 40 };
  write(`${folder}/remarks/${remark}.png`, dot(220, 60, 60));
  writeRecord(`${folder}/remarks/${remark}.json`, {
    text: "The door is too low, and this lamp hides the hinge.",
    view: {
      kind: "scene",
      sceneId: scene,
      scene: "Garden",
      camera: { ...camera, viewHeight: 6 },
    },
    marks: [
      {
        mark: 1,
        kind: "box",
        color: "red",
        text: "Too low",
        box: [30, 20.5, 60, 80],
        pointsAt: [{ instanceId: frame, name: "Door", parts: ["Leaf"] }],
      },
      { mark: 2, kind: "circle", color: "yellow", box: [40, 10, 50, 20] },
      { mark: 3, kind: "arrow", color: "blue", from: [10, 10], to: [45, 15] },
      { mark: 4, kind: "note", color: "white", text: "Hinge", at: [32, 50] },
    ],
    picks: [{ modelId: door, model: "Door", objectId: frame }],
    id: remark,
    createdAt: time(20),
    updatedAt: time(22),
    state: "answered",
    picture: true,
    readBy: "agent",
    answers: [
      { by: "agent", at: time(21), text: "Which lamp do you mean?" },
      { by: "person", at: time(21), text: "The one on the socket." },
      { by: "agent", at: time(22), text: "I hid it, and the door is 10 cm taller." },
    ],
  });
  writeRecord(`${folder}/remarks/${about}.json`, {
    text: "Make the frame darker.",
    view: { kind: "model", modelId: door, model: "Door", revisionId: second, camera },
    marks: [],
    picks: [],
    id: about,
    createdAt: time(23),
    updatedAt: time(23),
    state: "waiting",
    picture: false,
    answers: [],
  });

  const [post, postVersion, dusk, postCapture] = [
    id(1, 1, 4),
    id(1, 2, 4),
    id(1, 3, 3),
    id(1, 12, 3),
  ];
  const [oldPalette, oldReference, oldDocument] = [id(1, 5, 2), id(1, 6, 3), id(1, 7, 3)];
  const oldSky = `environments/old-sky-${sha(sky).slice(0, 8)}.hdr`;
  const piece = {
    id: id(1, 4, 4),
    modelId: post,
    position: [2, 0, 0],
    rotation: [0, 0, 0],
    scale: 1,
    groupId: id(1, 11, 2),
  };
  write(
    `${folder}/models/${post}/${postVersion}.glb`,
    box(["Post", "socket_top"], [0.2, 1, 0.2], [0.5, 0.5, 0.5]),
  );
  write(`${folder}/references/${oldReference}.png`, dot(10, 20, 30));
  write(`${folder}/captures/${postCapture}.png`, dot(30, 20, 10));
  write(`${folder}/${oldSky}`, sky);
  write(`${folder}/${oldSky.replace(/hdr$/, "png")}`, dot(120, 160, 220));
  write(`${folder}/documents/${oldDocument}/source.md`, text);
  write(`${folder}/documents/${oldDocument}/text.json`, JSON.stringify([text]));
  writeRecord(`${folder}/removed/${id(1, 16)}.json`, {
    id: id(1, 16),
    at: time(30),
    models: [
      {
        index: 1,
        item: {
          id: post,
          name: "Post",
          brief: "",
          tags: [],
          status: "in-progress",
          references: [],
          revisions: [
            {
              id: postVersion,
              path: `models/${post}/${postVersion}.glb`,
              source: "import",
              note: "",
              ...at(17),
            },
          ],
          selectedRevisionId: postVersion,
        },
      },
    ],
    scenes: [
      {
        index: 2,
        item: {
          id: dusk,
          name: "Dusk",
          objects: [],
          background: "slate",
          ground: "grid",
          lighting: "dusk",
          camera: [5, 4, 6],
        },
      },
    ],
    palettes: [
      {
        index: 1,
        item: {
          id: oldPalette,
          name: "Greys",
          colors: [
            { name: "Light", color: "#cccccc" },
            { name: "Dark", color: "#333333" },
          ],
        },
      },
    ],
    references: [
      {
        index: 1,
        item: {
          id: oldReference,
          name: "Post",
          note: "",
          path: `references/${oldReference}.png`,
          ...at(18),
        },
      },
    ],
    documents: [
      {
        index: 2,
        item: {
          id: oldDocument,
          name: "old.md",
          note: "",
          kind: "markdown",
          path: `documents/${oldDocument}/source.md`,
          pageCount: 1,
          ...at(19),
        },
      },
    ],
    skies: [
      {
        index: 1,
        item: {
          path: oldSky,
          previewPath: oldSky.replace(/hdr$/, "png"),
          name: "Old sky",
          bytes: sky.length,
          width: 8,
          height: 4,
          scale: 0.75,
          ...at(19),
        },
      },
    ],
    captures: [
      {
        index: 2,
        item: `captures/${postCapture}.png`,
        name: "The post",
        sceneId: scene,
        cover: true,
      },
    ],
    pieces: [
      {
        sceneId: scene,
        objects: [{ index: 2, item: piece }],
        groups: [{ id: id(1, 11, 2), name: "Posts" }],
        effects: [{ set: "sparks", effect: "burst", attach: { to: piece.id, spot: "socket_top" } }],
        held: [
          {
            ...piece,
            id: id(1, 4, 5),
            modelId: door,
            groupId: group,
            attached: { to: piece.id, spot: "socket_top" },
          },
        ],
      },
    ],
    captureScenes: { [captures[1]]: dusk },
    world: { sceneId: dusk, shotId: id(1, 8, 3), at: [0, 0, 0] },
    showcaseSceneId: dusk,
  });
}

function olderPack(): void {
  const pack = id(2, 0);
  const folder = `packs-data/packs/${pack}`;
  const model = id(2, 1);
  const [scene, turn, chat] = [id(2, 3), id(2, 4), id(2, 5)];
  const made = box(["Leaf"], [1, 1, 1], [0.6, 0.3, 0.2]);
  const module = "SIZE = 1\n";
  const modulePath = `modules/shared_parts/${sha(module).slice(0, 12)}.py`;
  // The format's older name.
  const table = effectText({
    format: "particle-effects",
    version: 1,
    kinds: {
      puff: { shape: "ball", colors: ["FFFFFF", "888888"], life: [10, 20], radius: [5, 40] },
    },
    effects: { puff: { emit: [{ kind: "puff" }] } },
  }).replace("particle-effects", "catkit-effects");
  const tableVersion = sha(table).slice(0, 16);
  const versions = [1, 2, 3].map((item) => id(2, 2, item)) as [string, string, string];
  const reference = id(2, 6);
  const file = (version: string, ending: string) => `models/${model}/${version}.${ending}`;

  for (const version of versions) write(`${folder}/${file(version, "glb")}`, made);
  write(`${folder}/${file(versions[2], "py")}`, "from shared_parts import SIZE\n");
  write(`${folder}/${file(versions[2], "blend")}`, "BLENDER-v300");
  write(`${folder}/${file(versions[2], "fbx")}`, "Kaydara FBX Binary  \0");
  write(`${folder}/${modulePath}`, module);
  write(`${folder}/effects/smoke.fx.json`, table);
  write(`${folder}/effects/versions/smoke/${tableVersion}.fx.json`, table);
  write(`${folder}/references/${reference}.png`, dot(1, 2, 3));
  write(`${folder}/reviews/${model}/${versions[2]}-ready-1.png`, dot(9, 9, 9));
  write(`${folder}/annotations/${id(2, 7)}.png`, dot(4, 5, 6));
  write(`${folder}/chat-images/${id(2, 8)}.png`, dot(7, 8, 9));
  write(`${folder}/chat-memory/${pack}/view.json`, "{}");
  write(`${folder}/chat-memory/${pack}/main/2026-01-02.jsonl`, '{"role":"user"}\n');

  const usage = {
    apiUsd: 0.01,
    usd: 0,
    cacheReadTokens: 10,
    inputTokens: 100,
    outputTokens: 20,
    steps: 1,
  };
  write(
    `${folder}/pack.json`,
    JSON.stringify({
      schemaVersion: 1,
      id: pack,
      name: "An older pack",
      sample: true,
      createdAt: time(0),
      updatedAt: time(50),
      styleNotes: "",
      references: [
        {
          id: reference,
          name: "Box",
          note: "",
          path: `references/${reference}.png`,
          createdAt: time(1),
        },
      ],
      models: [
        {
          id: model,
          name: "Box",
          brief: "",
          tags: [],
          status: "ready",
          references: [],
          revisions: [
            {
              id: versions[0],
              path: file(versions[0], "glb"),
              source: "tripo",
              note: "",
              createdAt: time(2),
              tripo: {
                taskId: "11111111-2222-4333-8444-555555555555",
                type: "multiview_to_model",
                modelVersion: "v3",
                inputs: {
                  prompt: "a box",
                  negativePrompt: "a ball",
                  referenceIds: [reference],
                  views: { front: reference },
                  sourceRevisionId: id(2, 2, 9),
                  sourceTaskId: "66666666-7777-4888-8999-aaaaaaaaaaaa",
                },
                options: { face_limit: 500, texture: false, style: "clay" },
                credits: 20,
                usd: 0.2,
                createdAt: time(2),
              },
              threadId: pack,
              turnId: turn,
            },
            {
              id: versions[1],
              parentRevisionId: null,
              path: file(versions[1], "glb"),
              source: "meshy",
              note: "",
              createdAt: time(3),
              paletteId: null,
              threadId: null,
              turnId: null,
              jobId: null,
            },
            {
              id: versions[2],
              parentRevisionId: versions[1],
              path: file(versions[2], "glb"),
              scriptPath: file(versions[2], "py"),
              scriptBase: "parent",
              blendPath: file(versions[2], "blend"),
              modules: { shared_parts: modulePath },
              source: "blender",
              note: "Rounder.",
              createdAt: time(4),
            },
          ],
          selectedRevisionId: versions[2],
          acceptance: { maxTriangles: 200 },
          reviews: [
            {
              mode: "ready",
              revisionId: versions[2],
              verdict: "ready",
              defects: [],
              reviewer: "a reviewer",
              at: time(5),
              key: sha("older").slice(0, 16),
              briefKey: sha("older brief").slice(0, 16),
              turnId: turn,
            },
          ],
        },
      ],
      scenes: [
        {
          id: scene,
          name: "Playground",
          objects: [
            {
              id: "first-box",
              modelId: model,
              position: [0, 0, 0],
              rotation: [0, 0, 0],
              scale: 1,
              groupId: null,
            },
          ],
          background: "cream",
          ground: "plain",
          lighting: "studio",
          camera: [5.5, 4.5, 7],
        },
      ],
      captures: [],
      modules: [{ name: "shared_parts", path: modulePath, updatedAt: time(4) }],
      effectSets: [{ name: "smoke", version: tableVersion, effects: ["puff"] }],
      showcaseSceneId: null,
      releaseHistory: [
        {
          version: "0.1",
          createdAt: time(6),
          fileName: "an-older-pack-0.1.zip",
          bytes: 100,
          sha256: sha("older release"),
          pieces: [
            {
              modelId: model,
              name: "Box",
              revisionId: versions[2],
              versionNumber: 3,
              revisionNote: "Rounder.",
              sha256: sha(made),
            },
          ],
        },
      ],
      annotations: [`annotations/${id(2, 7)}.png`],
      chatImages: [`chat-images/${id(2, 8)}.png`],
      threads: [
        {
          id: pack,
          title: "Chat",
          titleSource: "auto",
          scope: { kind: "pack" },
          createdAt: time(0),
          updatedAt: time(7),
          sessionId: "session-1",
          chat: [
            { id: id(2, 9), role: "user", text: "Make a box.", createdAt: time(1), turnId: turn },
            { id: id(2, 9, 2), role: "assistant", text: "Here it is.", createdAt: time(4) },
          ],
          recordedStreams: [{ sessionId: "session-1", through: 12 }],
          spend: {
            background: { memory: usage, prediction: usage, title: usage },
            callIds: ["call-1"],
            images: { callIds: ["call-2"], count: 1, usd: 0.02 },
            models: { "some-model": usage },
            models3d: { callIds: ["call-3"], count: 1, credits: 20, usd: 0.2 },
          },
          usageByTurn: [
            {
              turnId: "turn-1",
              catkitTurnId: turn,
              sessionId: "session-1",
              lastStepIndex: 0,
              partial: true,
              steps: [
                {
                  stepIndex: 0,
                  turnId: "turn-1",
                  modelId: "some-model",
                  inputTokens: 100,
                  outputTokens: 20,
                  cacheReadTokens: 10,
                  cacheWriteTokens: 5,
                  timing: {
                    ms: 900,
                    startedAt: time(1),
                    waitMs: 5,
                    compactionMs: 0,
                    tools: [{ name: "create_model", ms: 700, phases: { render: 300 } }],
                  },
                },
              ],
            },
          ],
          workCheckpoint: {
            objective: "A box.",
            completed: [],
            next: [],
            issues: [],
            updatedAt: time(4),
          },
        },
        {
          id: chat,
          title: "About the box",
          scope: { kind: "model", itemId: model },
          sessionId: null,
          chat: [],
        },
      ],
      activeThreadId: pack,
    }),
  );
}

fs.rmSync(root, { recursive: true, force: true });
writeRecord("settings.json", { review: { by: "agent" } });
writeRecord("profile.json", {
  name: "A studio",
  website: "https://example.com",
  license: "CC-BY-4.0",
  about: "Small gardens.",
});
writeRecord("packs-data/library.json", { format: 1 });
everyField();
olderPack();
