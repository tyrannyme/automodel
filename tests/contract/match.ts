/** Compares an answer with what a case expects of it. tests/contract-2/README.md explains the patterns. */
import fs from "node:fs";
import path from "node:path";
import { inflateRawSync } from "node:zlib";
import { isDeepStrictEqual } from "node:util";

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const kinds: Record<string, (value: any) => boolean> = {
  "<id>": (value) => uuid.test(value),
  "<time>": (value) => /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value),
  "<job>": (value) => /^job-[0-9a-f]{12}$/.test(value),
  "<path>": (value) => typeof value === "string" && path.isAbsolute(value),
  "<text>": (value) => typeof value === "string" && value.length > 0,
  "<number>": (value) => typeof value === "number",
  "<any>": (value) => value !== undefined,
  "<none>": (value) => value === undefined,
};

/** Its path without links, also when it or folders above it aren't there. */
const real = (file: string): string => {
  try {
    return fs.realpathSync(file);
  } catch {
    const above = path.dirname(file);
    return above === file ? file : path.join(real(above), path.basename(file));
  }
};

const isObject = (value: unknown): value is Record<string, any> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** What differs, each with where; empty when it matches. Paths are from the case's folder. */
export function differences(value: any, wanted: any, folder: string, at = "answer"): string[] {
  const shown = JSON.stringify(value)?.slice(0, 300) ?? "nothing";
  const differs = [`${at} is ${shown}, not ${JSON.stringify(wanted).slice(0, 300)}`];
  const deeper = (item: any, pattern: any, name: string) =>
    differences(item, pattern, folder, `${at}${name}`);
  if (typeof wanted === "string") {
    if (kinds[wanted]) return kinds[wanted](value) ? [] : differs;
    if (wanted.startsWith("re:"))
      return typeof value === "string" && new RegExp(wanted.slice(3), "s").test(value)
        ? []
        : differs;
    if (wanted.startsWith("path:"))
      return typeof value === "string" &&
        path.isAbsolute(value) &&
        real(value) === real(path.resolve(folder, wanted.slice(5)))
        ? []
        : differs;
    return value === wanted ? [] : differs;
  }
  if (Array.isArray(wanted)) {
    if (!Array.isArray(value) || value.length !== wanted.length) return differs;
    return wanted.flatMap((item, index) => deeper(value[index], item, `[${index}]`));
  }
  if (!isObject(wanted)) return value === wanted ? [] : differs;
  if ("$about" in wanted)
    return typeof value === "number" && Math.abs(value - wanted.$about) <= wanted.$within
      ? []
      : differs;
  if ("$count" in wanted)
    return Array.isArray(value) && value.length === wanted.$count ? [] : differs;
  if ("$has" in wanted) {
    if (!Array.isArray(value)) return differs;
    return wanted.$has.flatMap((item: any) =>
      value.some((one) => !differences(one, item, folder).length)
        ? []
        : [`${at} has nothing like ${JSON.stringify(item).slice(0, 300)}: ${shown}`],
    );
  }
  if (!isObject(value)) return differs;
  return Object.entries(wanted).flatMap(([name, item]) => deeper(value[name], item, `.${name}`));
}

/** What a file is, by its first bytes, with a picture's size. */
export function sniff(bytes: Buffer): { type: string; width?: number; height?: number } {
  const start = bytes.toString("latin1", 0, 20);
  if (start.startsWith("\x89PNG"))
    return { type: "png", width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  if (start.startsWith("\xff\xd8\xff")) return { type: "jpeg" };
  if (start.startsWith("RIFF") && start.slice(8, 12) === "WEBP") return { type: "webp" };
  if (start.startsWith("\x1aE\xdf\xa3")) return { type: "webm" };
  if (start.startsWith("GIF8")) return { type: "gif" };
  if (start.startsWith("glTF")) return { type: "glb" };
  if (start.startsWith("Kaydara FBX Binary")) return { type: "fbx" };
  if (start.startsWith("PK\x03\x04")) return { type: "zip" };
  return { type: "other" };
}

/** The names in a ZIP, from the directory at its end. */
export const zipNames = (bytes: Buffer): string[] => [...zipFiles(bytes).keys()];

/** The files in a ZIP, each read when it is asked for. */
export function zipFiles(bytes: Buffer): Map<string, () => Buffer> {
  const end = bytes.lastIndexOf("PK\x05\x06", bytes.length, "latin1");
  const files = new Map<string, () => Buffer>();
  let at = bytes.readUInt32LE(end + 16);
  for (let left = bytes.readUInt16LE(end + 10); left > 0; left -= 1) {
    const [name, extra, comment] = [28, 30, 32].map((offset) => bytes.readUInt16LE(at + offset));
    const method = bytes.readUInt16LE(at + 10);
    const [size, start] = [20, 42].map((offset) => bytes.readUInt32LE(at + offset));
    files.set(bytes.toString("utf8", at + 46, at + 46 + name!), () => {
      const from = start! + 30 + bytes.readUInt16LE(start! + 26) + bytes.readUInt16LE(start! + 28);
      const packed = bytes.subarray(from, from + size!);
      return method ? inflateRawSync(packed) : packed;
    });
    at += 46 + name! + extra! + comment!;
  }
  return files;
}

/** JSON is compared by what it says, and a WebP only has to be one. */
function sameFile(found: string, wanted: string) {
  const [is, should] = [found, wanted].map((file) => fs.readFileSync(file));
  if (found.endsWith(".webp")) return sniff(is!).type === "webp";
  if (!found.endsWith(".json") || found.endsWith(".fx.json")) return is!.equals(should!);
  return isDeepStrictEqual(JSON.parse(is!.toString()), JSON.parse(should!.toString()));
}

/** What differs between two folders. JSON goes by what it says, and a WebP only has to be one. */
export function folderDifferences(folder: string, wanted: string, at: string): string[] {
  if (fs.statSync(wanted).isFile())
    return sameFile(folder, wanted) ? [] : [`${at} isn't what it should be`];
  const filesOf = (place: string) =>
    fs
      .readdirSync(place, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => path.relative(place, path.join(entry.parentPath, entry.name)));
  const found = new Set(filesOf(folder));
  const there = filesOf(wanted);
  return [
    ...there.flatMap((file) => {
      if (!found.delete(file)) return [`${at} has no ${file}`];
      return sameFile(path.join(folder, file), path.join(wanted, file))
        ? []
        : [`${at}/${file} isn't what it should be`];
    }),
    ...[...found].map((file) => `${at} has ${file} too`),
  ];
}
