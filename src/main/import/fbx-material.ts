import fs from "node:fs";
import path from "node:path";
import { imageSize } from "../../../agent/lib/image-limits.ts";
import { check, Glb, readFile } from "./glb.ts";
import type { FbxObject } from "./fbx-tree.ts";

function beside(directory: string, reference: string) {
  const name = path.posix.basename(reference);
  let outside = false;
  for (const relative of [reference, name]) {
    // A Unix absolute name in an FBX's RelativeFilename is relative to the model.
    const candidate = path.join(directory, relative);
    const inside = (file: string) => {
      const rel = path.relative(directory, file);
      return !path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + path.sep);
    };
    if (!inside(candidate) || (process.platform === "win32" && path.win32.isAbsolute(relative))) {
      outside = true;
      continue;
    }
    if (!fs.existsSync(candidate)) continue;
    const real = fs.realpathSync(candidate);
    if (!inside(real)) {
      outside = true;
      continue;
    }
    if (fs.statSync(real).isFile()) return { bytes: readFile(real, 80 * 1024 * 1024) };
  }
  return { missing: name + (outside ? " (outside the model's folder)" : "") };
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));
export function materials(file: string, glb: Glb) {
  const directory = fs.realpathSync(path.dirname(file));
  const missing = new Set<string>(),
    images = new Map<string, number>(),
    cache = new Map<string, number>();
  let visits = 0;
  function texture(map: FbxObject, sets: string[]) {
    const video = map.connected("Video")[0] ?? map;
    const location = (
      video.text("RelativeFilename") ||
      map.text("RelativeFilename") ||
      video.text("Filename") ||
      map.text("FileName") ||
      video.name
    ).replaceAll("\\", "/");
    const name = path.posix.basename(location);
    const content = video.get("Content")?.values;
    const key = content?.length ? "video:" + video.id : "file:" + location;
    if (!images.has(key)) {
      let bytes: Uint8Array | undefined;
      if (content?.length)
        bytes = Buffer.isBuffer(content[0]) ? content[0] : Buffer.from(content.join(""), "base64");
      if (!bytes?.length) {
        const found = beside(directory, location);
        bytes = found.bytes;
        if (found.missing) missing.add(found.missing);
      }
      if (bytes) {
        const info = imageSize(bytes);
        check(
          info &&
            info.width > 0 &&
            info.height > 0 &&
            info.width * info.height <= 64000000 &&
            ["png", "jpeg", "webp"].includes(info.format),
          name + ": Expected a PNG, JPEG or WebP texture.",
        );
        const source =
          glb.images.push({ name, bufferView: glb.view(bytes), mimeType: "image/" + info.format }) -
          1;
        const sampler =
          glb.samplers.push({
            wrapS: map.number("WrapModeU") ? 33071 : 10497,
            wrapT: map.number("WrapModeV") ? 33071 : 10497,
          }) - 1;
        if (info.format === "webp") glb.extensions.add("EXT_texture_webp");
        const index =
          glb.textures.push(
            info.format === "webp"
              ? { sampler, extensions: { EXT_texture_webp: { source } } }
              : { sampler, source },
          ) - 1;
        images.set(key, index);
      } else images.set(key, -1);
    }
    const index = images.get(key)!;
    if (index < 0) return;
    const texCoord = Math.max(0, sets.indexOf(String(map.properties.get("UVSet")?.[0] ?? "")));
    return { index, texCoord };
  }
  function material(m: FbxObject, sets: string[]) {
    const key = JSON.stringify([m.id, sets]);
    if (cache.has(key)) return cache.get(key)!;
    const maps = new Map<string, { index: number; texCoord: number }>();
    for (const { object, property } of m.links) {
      check(++visits < 200000, "Too many texture references.");
      if (object.key !== "Texture") continue;
      const slot = /normal|bump/i.test(property)
        ? "normal"
        : /emiss/i.test(property)
          ? "glow"
          : /ambient|occlusion/i.test(property)
            ? "occlusion"
            : /transparen|opacity/i.test(property)
              ? "alpha"
              : /diffuse|base.?color|^$/i.test(property)
                ? "base"
                : undefined;
      if (!slot) continue;
      const info = texture(object, sets);
      if (info) maps.set(slot, info);
    }
    const alpha = clamp(m.number("Opacity", 1 - m.number("TransparencyFactor")));
    const base = maps.get("base") ?? maps.get("alpha");
    const diffuse = m.vector(m.properties.has("DiffuseColor") ? "DiffuseColor" : "Diffuse", 0.8);
    const color = base ? [1, 1, 1] : diffuse.map((v) => clamp(v * m.number("DiffuseFactor", 1)));
    const glow = m
      .vector("EmissiveColor", maps.has("glow") ? 1 : 0)
      .map((v) => clamp(v * m.number("EmissiveFactor", 1)));
    const index =
      glb.materials.push({
        name: m.name,
        alphaMode: alpha < 1 || maps.has("alpha") ? "BLEND" : "OPAQUE",
        pbrMetallicRoughness: {
          baseColorFactor: [...color, alpha],
          metallicFactor: clamp(m.number("ReflectionFactor")),
          roughnessFactor: 1 - Math.sqrt(clamp(m.number("Shininess", 25) / 100)),
          baseColorTexture: base,
        },
        normalTexture: maps.get("normal"),
        occlusionTexture: maps.get("occlusion"),
        emissiveTexture: maps.get("glow"),
        emissiveFactor: glow,
      }) - 1;
    cache.set(key, index);
    return index;
  }
  return { material, missing };
}
