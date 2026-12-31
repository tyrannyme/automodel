/**
 * Writes `fixtures/format-2/`, the example that docs/format-2 describes: what the conversion makes
 * of `fixtures/format/`, and a pack that was never in format 1.
 *
 *   node scripts/format-2/example.ts
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { unzlibSync, zipSync, type ZippableFile } from "fflate";
import type { Pack } from "../../src/shared/pack.ts";
import { convertPack, type Item } from "./convert.ts";

const fixtures = path.join(import.meta.dirname, "../../fixtures");
const oldPacks = path.join(fixtures, "format/packs-data/packs");
const sha256 = (contents: Uint8Array | string) =>
  createHash("sha256").update(contents).digest("hex");
const time = (minute: number) => new Date(Date.UTC(2026, 0, 3, 3, minute)).toISOString();

/** The example's review pictures, two grey pixels each, as lossless WebP by the hash of the PNG. */
const pictures = new Map(
  [
    [[60, 60, 60], "UklGRh4AAABXRUJQVlA4TBEAAAAvAQAAAAdQnvKUp/+BiOh/AAA="],
    [[9, 9, 9], "UklGRh4AAABXRUJQVlA4TBEAAAAvAQAAAAfQhCY0of+BiOh/AAA="],
  ].map(([grey, webp]) => [String(grey), Buffer.from(webp as string, "base64")]),
);
function toWebp(png: Buffer): Buffer {
  // Uncompressed or not, the one row is a filter byte and then the pixels.
  const start = png.indexOf("IDAT") + 4;
  const row = unzlibSync(png.subarray(start, start + png.readUInt32BE(start - 8)));
  const webp = pictures.get(String([...row.subarray(1, 4)]));
  if (!webp) throw new Error("Add the WebP copy of this review picture to scripts/format-2.");
  return webp;
}

function filesIn(folder: string): string[] {
  return fs
    .readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)))
    .map((file) => file.replaceAll("\\", "/"))
    .sort();
}

/** Every file of the example library, by its path. */
export function exampleLibrary(): Map<string, Buffer> {
  const library = new Map<string, Buffer>();
  const write = (file: string, contents: Uint8Array | string) =>
    library.set(file, Buffer.from(contents));
  const json = (value: unknown) => JSON.stringify(value);
  const setting = (name: string) =>
    JSON.parse(fs.readFileSync(path.join(fixtures, "format", name), "utf8")) as Item;

  for (const id of fs.readdirSync(oldPacks).sort()) {
    const folder = path.join(oldPacks, id);
    const read = (file: string) => fs.readFileSync(path.join(folder, file));
    const old = JSON.parse(read("pack.json").toString("utf8")) as Pack;
    const { pack, files } = convertPack(old, { files: filesIn(folder), read });
    for (const [to, file] of files)
      write(
        `packs/${id}/${to}`,
        "text" in file ? file.text : file.webp ? toWebp(read(file.from)) : read(file.from),
      );
    write(`packs/${id}/pack.json`, json(pack));
  }
  const { id, files } = newPack(library);
  for (const [file, contents] of files) write(`packs/${id}/${file}`, contents);
  write(`deleted/a-new-pack-00000003-0017-4000-8000-000000000001.zip`, backup(files));
  write("settings.json", json({ ...setting("settings.json"), profile: setting("profile.json") }));
  write("converted.json", json({ from: 1, at: time(0), packs: [], failed: [] }));
  write("library.json", json({ format: 2, exampleMade: true }));
  return library;
}

/** A pack with the fields that a converted one never has. */
function newPack(library: ReadonlyMap<string, Buffer>) {
  const uuid = (kind: number, item = 1) =>
    `00000003-${String(kind).padStart(4, "0")}-4000-8000-${String(item).padStart(12, "0")}`;
  const [id, model, version, scene, object, shot] = [0, 1, 2, 3, 4, 8].map((kind) => uuid(kind));
  const capture = uuid(12);
  const from = (part: string) => [...library].find(([file]) => file.includes(part))![1];
  const effects = from("effects/sparks/");
  const set = { name: "sparks", version: sha256(effects).slice(0, 16) };
  const script = 'import { box } from "flesh";\n\nexport default box({ size: [1, 1, 1] });\n';
  const camera = { position: [3, 2, 4], target: [0, 0.5, 0], projection: "perspective", fov: 36 };
  const pack = {
    format: 2,
    name: "A new pack",
    createdAt: time(0),
    updatedAt: time(9),
    cover: capture,
    style: "",
    palettes: [],
    notes: [],
    modules: [],
    effectSets: [
      {
        ...set,
        effects: ["burst"],
        reviews: [
          {
            effect: "burst",
            version: set.version,
            verdict: "ready",
            defects: [],
            reviewer: "agent, independent",
            at: time(4),
          },
        ],
      },
    ],
    references: [],
    documents: [],
    skies: [],
    models: [
      {
        id: model,
        name: "Box",
        brief: "",
        tags: [],
        versions: [
          {
            id: version,
            source: "flesh",
            note: "",
            createdAt: time(1),
            ready: true,
            script: { type: "ts", base: "empty" },
            job: "job-0123456789ab",
          },
        ],
        current: version,
        reviews: [
          {
            mode: "ready",
            version,
            verdict: "ready",
            defects: [],
            reviewer: "agent, independent",
            at: time(2),
            key: sha256("all it looked at"),
            briefKey: sha256("without the request"),
          },
        ],
      },
      {
        id: uuid(1, 2),
        name: "Lid",
        brief: "Fits the box.",
        tags: [],
        versions: [],
        reviews: [],
      },
    ],
    scenes: [
      {
        id: scene,
        name: "Table",
        camera,
        look: {
          background: "#eef0f2",
          floor: { show: "plain", color: "#dfe2e6" },
          fog: { color: "#eef0f2", density: 0 },
          sun: { azimuth: -35, elevation: 50, color: "#ffffff", intensity: 2, softness: 1 },
          ambient: { sky: "#ffffff", ground: "#c3c4c7", intensity: 1.3 },
          exposure: 1,
        },
        objects: [{ id: object, model, position: [0, 0, 0], rotation: [0, 45, 0], scale: 1 }],
        groups: [],
        lights: [],
        particles: [],
        effects: [
          {
            id: uuid(18),
            set: "sparks",
            effect: "burst",
            position: [0, 1, 0],
            size: 1.5,
            seed: 0,
            amount: 1,
            tint: "#ffffff",
            wind: [0.5, 0, 0],
          },
        ],
        shots: [{ id: shot, name: "Front", width: 1280, height: 720, camera }],
      },
    ],
    captures: [{ id: capture, scene, shot, createdAt: time(5) }],
    films: [],
    releases: [],
  };
  const remark = {
    id: uuid(15),
    createdAt: time(6),
    updatedAt: time(6),
    state: "waiting",
    text: "Give it a lid.",
    marks: [],
    picks: [{ model, name: "Box", object }],
    takenBy: "agent",
    takenAt: time(7),
    answers: [],
  };
  const files = new Map<string, Buffer>([
    [`models/${model}/${version}.glb`, from("/00000001-0002-4000-8000-000000000001.glb")],
    [`models/${model}/${version}.ts`, Buffer.from(script)],
    [`effects/sparks/${set.version}.fx.json`, effects],
    [`captures/${capture}.png`, from("/captures/")],
    [`remarks/${remark.id}.json`, Buffer.from(JSON.stringify(remark))],
    ["pack.json", Buffer.from(JSON.stringify(pack))],
  ]);
  return { id: id!, files };
}

function backup(files: ReadonlyMap<string, Buffer>): Uint8Array {
  const list = {
    format: "pack-backup",
    version: 2,
    createdAt: time(10),
    files: [...files].map(([file, contents]) => ({
      path: file,
      bytes: contents.length,
      sha256: sha256(contents),
    })),
  };
  const entries: Record<string, ZippableFile> = {};
  const mtime = new Date(2026, 0, 3);
  for (const [file, contents] of [...files, ["backup.json", Buffer.from(JSON.stringify(list))]] as [
    string,
    Buffer,
  ][])
    entries[file] = [contents, { level: file.endsWith(".png") ? 0 : 6, mtime }];
  return zipSync(entries);
}

if (process.argv[1] === import.meta.filename) {
  const root = path.join(fixtures, "format-2");
  fs.rmSync(root, { recursive: true, force: true });
  for (const [file, contents] of exampleLibrary()) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), contents);
  }
}
