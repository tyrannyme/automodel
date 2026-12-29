import jpeg from "jpeg-js";
import { decodePng } from "../../../agent/lib/glb-palette.ts";
import { encodePng } from "../../../agent/lib/image-limits.ts";
import { Scene, field, int, properties, property } from "./binary.ts";
import { embedded, Input, type Material, type TextureInfo } from "./input.ts";

// IEC 61966-2-1. glTF vertex colours and tint factors are linear. FBX
// consumers including FBXLoader read the colour layer as sRGB.
export const srgb = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

function tinted(data: Uint8Array, format: string, factor: number[]) {
  const image = format === "png" ? decodePng(data) : jpeg.decode(data, { useTArray: true });
  const rgba = "rgba" in image ? image.rgba : image.data;
  const tables = factor.map((by, c) =>
    Uint8Array.from({ length: 256 }, (_, i) => {
      const v = i / 255;
      const linear = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      return Math.round(255 * (c === 3 ? v * by : srgb(linear * by)));
    }),
  );
  for (let i = 0; i < rgba.length; i++) rgba[i] = tables[i % 4]![rgba[i]!]!;
  return encodePng(rgba, image);
}

// KHR_texture_transform is applied before changing the V origin to the bottom.
function placement(info?: TextureInfo) {
  const transform = info?.extensions?.KHR_texture_transform;
  const [u, v] = transform?.offset ?? [0, 0],
    [x, y] = transform?.scale ?? [1, 1];
  const angle = transform?.rotation ?? 0;
  return { set: transform?.texCoord ?? info?.texCoord ?? 0, u, v, x, y, angle };
}
type Placement = ReturnType<typeof placement>;
export function materials(scene: Scene, input: Input, leftOut: string[]) {
  const { model } = input;
  const videos = new Map<string, { id: bigint; file: string }>();
  const made = new Map<number, { id: bigint; uv: Placement; textured: boolean }>();
  function texture(info: TextureInfo, factor: number[], slot: string, id: bigint) {
    const texture = model.textures?.[info.index];
    const source = texture?.source ?? texture?.extensions?.EXT_texture_webp?.source;
    const image = model.images?.[source!];
    if (!image) throw new Error(`Missing image for ${slot}. Embed it in the GLB.`);
    const key = JSON.stringify([source, ...factor]);
    let video = videos.get(key);
    if (!video) {
      let data: Uint8Array = image.uri ? embedded(image.uri) : input.view(image.bufferView!);
      let format = data[0] === 137 ? "png" : data[0] === 255 ? "jpg" : data[0] === 82 ? "webp" : "";
      if (!format) throw new Error(`Unsupported ${slot} image. Use PNG or JPEG.`);
      if (factor.some((value) => value !== 1)) {
        if (format === "webp") throw new Error("For a tinted texture use PNG or JPEG.");
        data = tinted(data, format, factor);
        format = "png";
      }
      const file = `image-${videos.size + 1}.${format}`;
      video = {
        file,
        id: scene.object(
          "Video",
          file,
          "Clip",
          field("Type", "Clip"),
          properties(property("Path", "KString", file)),
          field("UseMipMap", int(0)),
          field("Filename", file),
          field("RelativeFilename", file),
          field("Content", Buffer.from(data)),
        ),
      };
      videos.set(key, video);
    }
    const sampler = texture?.sampler === undefined ? undefined : model.samplers?.[texture.sampler];
    const name = slot + "_" + id;
    const map = scene.object(
      "Texture",
      name,
      "",
      field("Type", "TextureVideoClip"),
      field("Version", int(202)),
      field("TextureName", name + "\0\x01Texture"),
      field("Media", video.file + "\0\x01Video"),
      field("FileName", video.file),
      field("RelativeFilename", video.file),
      properties(
        property("UVSet", "KString", "Textures"),
        property("WrapModeU", "enum", int(Number(sampler?.wrapS === 33071))),
        property("WrapModeV", "enum", int(Number(sampler?.wrapT === 33071))),
      ),
    );
    scene.connect(video.id, map);
    scene.connect(map, id, slot);
    return map;
  }
  return (index = -1) => {
    const existing = made.get(index);
    if (existing) return existing;
    const material: Material = index === -1 ? {} : model.materials![index]!;
    const name = material.name || `Material ${index + 1}`;
    const pbr = material.pbrMetallicRoughness;
    const base = pbr?.baseColorTexture;
    const alpha = !!material.alphaMode && material.alphaMode !== "OPAQUE";
    const colour = pbr?.baseColorFactor ?? [1, 1, 1, 1];
    const diffuse = base ? [1, 1, 1] : colour.slice(0, 3);
    const opacity = alpha && !base ? colour[3]! : 1;
    const glow = material.emissiveFactor ?? [0, 0, 0];
    const emission = material.emissiveTexture ? [1, 1, 1] : glow;
    const strength = Number(
      material.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1,
    );
    const id = scene.object(
      "Material",
      name,
      "",
      field("Version", int(102)),
      field("ShadingModel", "Phong"),
      field("MultiLayer", int(0)),
      properties(
        property("DiffuseColor", "Color", ...diffuse),
        property("Diffuse", "Color", ...diffuse.map(srgb)),
        property("Opacity", "Number", opacity),
        property("TransparencyFactor", "Number", 1 - opacity),
        property("EmissiveColor", "Color", ...emission),
        property("Emissive", "Color", ...emission.map(srgb)),
        property("EmissiveFactor", "Number", strength),
        property("Shininess", "Number", 100 * (1 - (pbr?.roughnessFactor ?? 1)) ** 2),
        property("ReflectionFactor", "Number", pbr?.metallicFactor ?? 1),
      ),
    );
    const missing: string[] = [];
    if (pbr?.metallicRoughnessTexture) missing.push("Metallic", "Roughness");
    if (material.occlusionTexture) missing.push("Occlusion");
    for (const extension of Object.values(material.extensions ?? {}))
      for (const key of Object.keys(extension)) if (key.endsWith("Texture")) missing.push(key);
    if (missing.length) leftOut.push(`${name}: ${missing.join(", ")}`);
    const uv = placement(base ?? material.emissiveTexture ?? material.normalTexture);
    const other: string[] = [];
    function attach(info: TextureInfo | undefined, factor: number[], slot: string, label: string) {
      if (!info) return;
      if (JSON.stringify(placement(info)) !== JSON.stringify(uv)) {
        other.push(label);
        return;
      }
      const map = texture(info, factor, slot, id);
      if (slot === "DiffuseColor" && alpha) scene.connect(map, id, "TransparencyFactor");
    }
    attach(base, [...colour.slice(0, 3), alpha ? colour[3]! : 1], "DiffuseColor", "Base Color");
    attach(material.emissiveTexture, [...glow, 1], "EmissiveColor", "Emission Color");
    attach(material.normalTexture, [1, 1, 1, 1], "NormalMap", "Normal");
    if (other.length) leftOut.push(`${name}: ${other.join(", ")}, on other UVs than its colour`);
    const result = {
      id,
      uv,
      textured: !!(base || material.emissiveTexture || material.normalTexture),
    };
    made.set(index, result);
    return result;
  };
}
