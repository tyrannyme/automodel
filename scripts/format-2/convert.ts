/**
 * Turns a pack of library format 1 into one of format 2, as docs/format-2/conversion.md says. It
 * makes the example of that format and checks its text; CatKit itself doesn't use it.
 */
import { createHash } from "node:crypto";
import type {
  ModelRevision,
  Pack,
  PackDocument,
  PackFilm,
  PackHdri,
  PackModel,
  PackModule,
  PlaygroundScene,
  ReferenceImage,
  SceneObject,
  SceneShot,
} from "../../src/shared/pack.ts";
import type { InstanceColors } from "../../src/shared/instance-colors.ts";
import type { RemovalRecord } from "../../src/main/pack-removal.ts";
import type { Remark } from "../../src/shared/remarks.ts";
import { resolveEnvironment } from "../../src/shared/scene-environment.ts";
import { resolvePostprocessing } from "../../src/shared/scene-postprocessing.ts";

/** The files of a pack in format 1. */
export interface Source {
  /** Every file's path in the pack. */
  files: readonly string[];
  read(file: string): Buffer;
}

/** A file of the converted pack: a copy of an old one, its picture as WebP, or new text. */
export type NewFile = { from: string; webp?: true } | { text: string };

export type Item = Record<string, unknown>;
export interface Converted {
  pack: Item;
  files: Map<string, NewFile>;
  /** What the new pack does without, in words. */
  leftOut: string[];
}

type Vector = [number, number, number];
type Effect = NonNullable<PlaygroundScene["effects"]>[number];
interface OldCamera {
  position: Vector;
  target: Vector;
  projection: "perspective" | "orthographic";
  fov: number;
  viewHeight?: number | undefined;
}

const sha256 = (contents: Uint8Array | string) =>
  createHash("sha256").update(contents).digest("hex");
const hash16 = (contents: Uint8Array | string) => sha256(contents).slice(0, 16);
const idPattern = /^[a-f0-9-]{36}$/;
const round = (value: number, digits = 6) => Number(value.toFixed(digits)) + 0;
const degrees = (radians: number) => round((radians * 180) / Math.PI);
const color = (value: string) => value.toLowerCase();
const ending = (file: string) => file.slice(file.lastIndexOf(".") + 1).toLowerCase();

/** The ID of something that had none: always the same for the same text. */
export function madeId(text: string): string {
  const digits = sha256(text).slice(0, 32).split("");
  digits[12] = "8";
  digits[16] = ((parseInt(digits[16]!, 16) & 3) | 8).toString(16);
  return digits.join("").replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "$1-$2-$3-$4-$5");
}

/** An object without the fields that have nothing to say. */
function fields(all: Record<string, unknown>): Item {
  return Object.fromEntries(
    Object.entries(all).filter(([, value]) => value !== undefined && value !== null),
  );
}
const filled = <T>(items: readonly T[] | null | undefined) => (items?.length ? items : undefined);
const nonEmpty = (item: Item) => (Object.keys(item).length ? item : undefined);
const flag = (value: unknown) => (value === true ? true : undefined);

const shades = (of: InstanceColors[string]) =>
  fields({
    color: color(of.color),
    shadow: of.shadow && color(of.shadow),
    highlight: of.highlight && color(of.highlight),
  });

export function convertCamera(old: OldCamera): Item {
  const { position, target, projection, fov } = old;
  const far = Math.hypot(...position.map((value, axis) => value - target[axis]!));
  const height = old.viewHeight ?? 2 * far * Math.tan((fov * Math.PI) / 360);
  return fields({
    position,
    target,
    projection,
    fov,
    viewHeight: projection === "orthographic" ? round(height) : undefined,
  });
}

export function convertPack(old: Pack, source: Source): Converted {
  const leftOut: string[] = [];
  const files = new Map<string, NewFile>();
  const there = new Set(source.files);
  const below = (folder: string) => source.files.filter((file) => file.startsWith(folder));
  /** The ID something keeps, or one made from what it was called. */
  const idOf = (kind: string, name: string) =>
    idPattern.test(name) ? name : madeId(`${old.id} ${kind} ${name}`);
  const fileId = (kind: string, file: string) => {
    const name = file.slice(file.lastIndexOf("/") + 1, file.lastIndexOf("."));
    return idPattern.test(name) ? name : madeId(`${old.id} ${kind} ${file}`);
  };
  const copy = (from: string, to: string, webp?: true) =>
    files.set(to, { from, ...(webp && { webp }) });

  const reference = (item: ReferenceImage, model?: string): Item | undefined => {
    if (!there.has(item.path)) {
      leftOut.push(`The reference ${item.name}: its file ${item.path} is gone.`);
      return undefined;
    }
    const type = ending(item.path) === "jpeg" ? "jpg" : ending(item.path);
    copy(item.path, `references/${item.id}.${type}`);
    const { id, name, note, createdAt, polyhaven } = item;
    return fields({ id, name, note, type, model, createdAt, polyhaven });
  };
  const document = (item: PackDocument): Item => {
    const type = item.kind === "pdf" ? "pdf" : "md";
    for (const file of below(`documents/${item.id}/`)) copy(file, file);
    const { id, name, note, pageCount, createdAt } = item;
    return { id, name, note, type, pages: pageCount, createdAt };
  };
  const skyId = (path: string) => madeId(`${old.id} sky ${path}`);
  const sky = (item: PackHdri): Item => {
    const [id, type] = [skyId(item.path), ending(item.path)];
    copy(item.path, `skies/${id}.${type}`);
    return fields({
      id,
      name: item.name,
      type,
      sha256: sha256(source.read(item.path)),
      bytes: item.bytes,
      width: item.width,
      height: item.height,
      scale: item.scale,
      sun: item.sun && { ...item.sun, color: color(item.sun.color) },
      provenance: item.provenance,
      polyhaven: item.polyhaven,
      createdAt: item.createdAt,
    });
  };

  /** The new version of each module file, by its old path. */
  const moduleVersions = new Map<string, string>();
  for (const file of below("modules/")) {
    const [, name, last] = file.split("/");
    if (!last || !/^[a-f0-9]{12}\.(ts|py)$/.test(last)) continue;
    const version = hash16(source.read(file));
    moduleVersions.set(file, version);
    copy(file, `modules/${name}/${version}.${ending(file)}`);
  }
  const module = (item: PackModule): Item =>
    fields({
      name: item.name,
      type: ending(item.path),
      version: moduleVersions.get(item.path),
      updatedAt: item.updatedAt,
      copiedFrom: item.copiedFrom,
    });

  /** The new version of each effect file, by `set/version`. */
  const effectVersions = new Map<string, string>();
  for (const file of below("effects/versions/")) {
    const [, , set, last] = file.split("/");
    const text = source.read(file).toString("utf8");
    const renamed = text.replace(
      /"format"(\s*):(\s*)"catkit-effects"/,
      '"format"$1:$2"particle-effects"',
    );
    const version = hash16(renamed);
    effectVersions.set(`${set}/${last!.slice(0, 16)}`, version);
    const to = `effects/${set}/${version}.fx.json`;
    if (renamed === text) copy(file, to);
    else files.set(to, { text: renamed });
  }

  const version = (item: ModelRevision, model: PackModel, folder: string): Item => {
    const name = `${folder}/${item.id}`;
    copy(item.path, `${name}.glb`);
    const script = item.scriptPath;
    if (script) copy(script, `${name}.${ending(script)}`);
    if (item.voxPath) copy(item.voxPath, `${name}.vox`);
    if (item.blendPath) copy(item.blendPath, `${name}.blend`);
    const verdicts = (model.reviews ?? []).filter(
      (review) => review.mode === "ready" && review.revisionId === item.id,
    );
    const ready =
      item.id === model.selectedRevisionId
        ? model.status === "ready"
        : verdicts.at(-1)?.verdict === "ready";
    return fields({
      id: item.id,
      parent: item.parentRevisionId,
      source: item.source,
      note: item.note,
      createdAt: item.createdAt,
      ready: flag(ready),
      script:
        script &&
        fields({
          type: ending(script),
          base: item.scriptBase ?? (item.parentRevisionId ? "parent" : "empty"),
          modules: nonEmpty(
            fields(
              Object.fromEntries(
                Object.entries(item.modules ?? {}).map(([key, file]) => [
                  key,
                  moduleVersions.get(file),
                ]),
              ),
            ),
          ),
          palette: item.paletteId && idOf("palette", item.paletteId),
          references: filled(item.referenceIds),
        }),
      vox: flag(Boolean(item.voxPath)),
      blend: flag(Boolean(item.blendPath)),
      polyhaven: filled(item.polyhaven),
    });
  };

  const model = (item: PackModel): Item => {
    const ids = new Set(item.revisions.map(({ id }) => id));
    const { maxTriangles: _old, ...acceptance } = (item.acceptance ?? {}) as Item;
    const reviews = (item.reviews ?? []).filter(({ revisionId }) => ids.has(revisionId));
    if (reviews.length !== (item.reviews ?? []).length)
      leftOut.push(`A review of ${item.name}: it names a version that isn't there.`);
    for (const file of below(`reviews/${item.id}/`)) {
      const [, of, mode, view] =
        /\/([a-f0-9-]{36})-(ready|blockout)-([a-z0-9]{1,24})\.png$/.exec(file) ?? [];
      if (of && ids.has(of)) copy(file, `reviews/${of}/${mode}-${view}.webp`, true);
    }
    return fields({
      id: item.id,
      name: item.name,
      brief: item.brief,
      tags: item.tags,
      versions: item.revisions.map((one) => version(one, item, `models/${item.id}`)),
      current: item.selectedRevisionId,
      folder: item.folder || undefined,
      role: item.role === "scene-support" ? item.role : undefined,
      collision: item.collision,
      provenance: nonEmpty({ ...item.provenance }),
      triangleBudget: item.triangleBudget,
      acceptance: nonEmpty(acceptance),
      reviews: reviews.map((review) =>
        fields({
          mode: review.mode,
          version: review.revisionId,
          verdict: review.verdict,
          defects: review.defects,
          face: review.face,
          reviewer: review.reviewer,
          at: review.at,
          references: filled(review.referenceIds),
        }),
      ),
    });
  };

  const attached = (scene: string, link: { to: string; spot: string; with?: string | undefined }) =>
    fields({ to: idOf(`object ${scene}`, link.to), spot: link.spot, with: link.with });
  const object = (scene: string, item: SceneObject): Item =>
    fields({
      id: idOf(`object ${scene}`, item.id),
      model: item.modelId,
      position: item.position,
      rotation: item.rotation.map(degrees),
      scale: item.scale,
      hidden: flag(item.hidden),
      part: item.part,
      group: item.groupId && idOf(`group ${scene}`, item.groupId),
      colors:
        item.colors &&
        nonEmpty(
          Object.fromEntries(Object.entries(item.colors).map(([slot, of]) => [slot, shades(of)])),
        ),
      pose: item.part ? undefined : item.pose,
      attached: item.attached && attached(scene, item.attached),
    });
  const group = (scene: string, item: { id: string; name: string }) => ({
    id: idOf(`group ${scene}`, item.id),
    name: item.name,
  });
  const effect = (scene: string, item: Effect, index: number | string): Item =>
    fields({
      id: madeId(`${old.id} effect ${scene} ${index}`),
      set: item.set,
      effect: item.effect,
      position: item.position,
      attached: item.attach && attached(scene, item.attach),
      size: (item.size ?? 1000) / 1000,
      seed: item.seed ?? 0,
      amount: (item.amount ?? 1000) / 1000,
      tint: `#${color(item.tint ?? "ffffff")}`,
      wind: (item.wind ?? [0, 0, 0]).map((value) => value / 1000),
    });
  const shot = (scene: string, item: SceneShot): Item => {
    const { film } = item;
    return fields({
      id: idOf(`shot ${scene}`, item.id),
      name: item.name,
      width: item.width,
      height: item.height,
      camera: convertCamera(item.camera),
      film:
        film &&
        fields({
          seconds: film.seconds,
          fps: film.fps,
          loop: flag(film.loop),
          orbit: film.orbit || undefined,
          cameraKeys: film.cameraKeys,
          objects: filled(
            film.objects?.map((moving) =>
              fields({
                object: moving.objectId && idOf(`object ${scene}`, moving.objectId),
                model: moving.modelId,
                clip: moving.clip,
                path: moving.path,
                closed: flag(moving.closed),
                turn: flag(moving.turn),
              }),
            ),
          ),
        }),
    });
  };
  const look = (scene: PlaygroundScene): Item => {
    const resolved = resolveEnvironment(scene);
    const [x, y, z] = resolved.sunPosition;
    const { hdri, sunAzimuth, sunElevation } = scene.environment ?? {};
    return fields({
      background: color(resolved.background),
      gradient: resolved.showSkyGradient
        ? {
            top: color(resolved.skyTop),
            horizon: color(resolved.skyHorizon),
            clouds: resolved.clouds,
            cloudSeed: resolved.cloudSeed,
            stars: resolved.stars,
          }
        : undefined,
      sky: hdri && {
        id: skyId(hdri.path),
        rotation: hdri.rotation ?? 0,
        intensity: hdri.intensity ?? 1,
        visible: hdri.background ?? true,
        blur: hdri.blur ?? 0,
        lightsModels: hdri.modelView ?? false,
      },
      floor: { show: scene.ground, color: color(resolved.ground) },
      fog: { color: color(resolved.fogColor), density: resolved.fogDensity },
      sun: {
        azimuth: sunAzimuth ?? degrees(Math.atan2(x, z)),
        elevation: sunElevation ?? degrees(Math.atan2(y, Math.hypot(x, z))),
        color: color(resolved.sunColor),
        intensity: resolved.sunIntensity,
        softness: resolved.shadowSoftness,
      },
      ambient: {
        sky: color(resolved.ambientSkyColor),
        ground: color(resolved.ambientGroundColor),
        intensity: resolved.ambientIntensity,
      },
      exposure: resolved.exposure,
      post: scene.postprocessing && resolvePostprocessing(scene.postprocessing),
    });
  };
  const scene = (item: PlaygroundScene): Item => {
    const { terrain, water } = item;
    return fields({
      id: item.id,
      name: item.name,
      camera: convertCamera({
        position: item.camera,
        target: item.cameraTarget ?? [0, 0.7, 0],
        projection: item.cameraProjection ?? "perspective",
        fov: item.cameraFov ?? 36,
        viewHeight: item.cameraViewHeight,
      }),
      look: look(item),
      terrain:
        terrain &&
        fields({
          shape: terrain.shape,
          width: terrain.width,
          depth: terrain.depth,
          thickness: terrain.thickness,
          center: terrain.center,
          topColor: color(terrain.topColor),
          sideColor: color(terrain.sideColor),
          hills: terrain.hillHeight
            ? {
                height: terrain.hillHeight,
                scale: terrain.hillScale ?? 5,
                seed: terrain.hillSeed ?? 0,
              }
            : undefined,
        }),
      water: water && { ...water, color: color(water.color) },
      objects: item.objects.map((one) => object(item.id, one)),
      groups: (item.groups ?? []).map((one) => group(item.id, one)),
      lights: (item.lights ?? []).map((light) => ({
        ...light,
        color: color(light.color),
        enabled: light.enabled ?? true,
        ...(light.type === "spot" && { angle: degrees(light.angle) }),
      })),
      particles: (item.particles ?? []).map((emitter) => ({
        ...emitter,
        color: color(emitter.color),
      })),
      effects: (item.effects ?? []).map((one, index) => effect(item.id, one, index)),
      shots: (item.shots ?? []).map((one) => shot(item.id, one)),
    });
  };
  const capture = (file: string, name?: string, of?: string): Item => {
    const id = fileId("capture", file);
    copy(file, `captures/${id}.png`);
    return fields({ id, name: name || undefined, scene: of });
  };
  const film = (item: PackFilm): Item => {
    const id = fileId("film", item.path);
    copy(item.path, `films/${id}.${ending(item.path)}`);
    return {
      id,
      name: item.name,
      type: ending(item.path),
      scene: item.sceneId,
      shot: idOf(`shot ${item.sceneId}`, item.shotId),
      seconds: item.seconds,
      createdAt: item.createdAt,
    };
  };
  const world = (item: NonNullable<Pack["world"]>): Item => ({
    scene: item.sceneId,
    shot: idOf(`shot ${item.sceneId}`, item.shotId),
    at: item.at,
  });
  const palette = (item: NonNullable<Pack["palettes"]>[number]): Item =>
    fields({
      id: idOf("palette", item.id),
      name: item.name,
      colors: item.colors.map((one) => ({ name: one.name, ...shades(one) })),
      copiedFrom: item.copiedFrom,
    });

  const records = below("removed/").map(
    (file) => JSON.parse(source.read(file).toString("utf8")) as RemovalRecord,
  );
  // A capture that stayed when its scene went still says which scene it was.
  const captureScenes = Object.assign(
    {},
    ...records.map((record) => record.captureScenes),
    old.captureScenes,
  ) as Record<string, string>;
  const captures = old.captures.filter((file) => {
    if (!there.has(file)) leftOut.push(`The capture ${file}: the file is gone.`);
    return there.has(file);
  });
  const films = (old.films ?? []).filter((item) => {
    if (!there.has(item.path)) leftOut.push(`The film ${item.name}: its file is gone.`);
    return there.has(item.path);
  });
  const references = [
    ...old.references.map((item) => reference(item)),
    ...old.models.flatMap((item) => item.references.map((one) => reference(one, item.id))),
  ].filter((item) => item !== undefined);

  const pack = fields({
    format: 2,
    name: old.name,
    createdAt: old.createdAt,
    updatedAt: old.updatedAt,
    example: flag(old.sample),
    favorite: flag(old.favorite),
    cover:
      old.coverCapture && captures.includes(old.coverCapture)
        ? fileId("capture", old.coverCapture)
        : undefined,
    style: old.styleNotes,
    triangleBudget: old.triangleBudget,
    noTextures: flag(old.noTextures),
    world: old.world && world(old.world),
    checkpoint: old.workCheckpoint,
    release: nonEmpty(
      fields({
        license: old.license || undefined,
        notes: old.releaseNotes || undefined,
        keepPartNames: flag(old.keepPartNames),
        fbx: old.releaseFbx === false ? false : undefined,
        scene: old.scenes.some(({ id }) => id === old.showcaseSceneId)
          ? old.showcaseSceneId
          : undefined,
      }),
    ),
    palettes: (old.palettes ?? []).map(palette),
    notes: old.notes ?? [],
    modules: (old.modules ?? []).map(module),
    effectSets: (old.effectSets ?? []).map((set) => {
      const current = effectVersions.get(`${set.name}/${set.version}`);
      return {
        name: set.name,
        version: current,
        effects: set.effects,
        reviews: Object.entries(set.reviews ?? {}).map(([name, review]) => ({
          effect: name,
          version: current,
          verdict: review.verdict,
          defects: review.defects,
        })),
      };
    }),
    references,
    documents: (old.documents ?? []).map(document),
    skies: (old.hdris ?? []).map(sky),
    models: old.models.map(model),
    scenes: old.scenes.map(scene),
    captures: captures.map((file) => capture(file, old.captureNames?.[file], captureScenes[file])),
    films: films.map(film),
    releases: (old.releaseHistory ?? []).map((release) =>
      fields({
        version: release.version,
        createdAt: release.createdAt,
        fileName: release.fileName,
        path: release.path,
        bytes: release.bytes,
        sha256: release.sha256,
        models: release.pieces.map((piece) =>
          fields({
            id: piece.modelId,
            name: piece.name,
            version: piece.revisionId,
            number: piece.versionNumber,
            note: piece.revisionNote,
            collision: piece.collisionSummary,
            sha256: piece.sha256,
          }),
        ),
      }),
    ),
  });

  for (const record of records) {
    const items: Item[] = [];
    const put = (list: string, index: number, item: Item | undefined, of?: string) => {
      if (item) items.push(fields({ list, scene: of, index, item }));
    };
    for (const { index, item } of record.palettes) put("palettes", index, palette(item));
    for (const { index, item, modelId } of record.references)
      put("references", modelId ? references.length : index, reference(item, modelId));
    for (const { index, item } of record.documents) put("documents", index, document(item));
    for (const { index, item } of record.skies) put("skies", index, sky(item));
    for (const { index, item } of record.models) {
      put("models", index, model(item));
      for (const one of item.references)
        put("references", references.length, reference(one, item.id));
    }
    for (const { index, item } of record.scenes) put("scenes", index, scene(item));
    let cover: string | undefined;
    for (const taken of record.captures) {
      if (!there.has(taken.item)) continue;
      put("captures", taken.index, capture(taken.item, taken.name, taken.sceneId));
      if (taken.cover) cover = fileId("capture", taken.item);
    }
    const links: Item[] = [];
    for (const { sceneId, objects, groups, effects, held } of record.pieces) {
      const now = old.scenes.find(({ id }) => id === sceneId);
      for (const one of groups)
        put("groups", now?.groups?.length ?? 0, group(sceneId, one), sceneId);
      for (const { index, item } of objects) put("objects", index, object(sceneId, item), sceneId);
      for (const [index, one] of effects.entries())
        put(
          "effects",
          now?.effects?.length ?? 0,
          effect(sceneId, one, `${record.id} ${index}`),
          sceneId,
        );
      for (const one of held) links.push({ scene: sceneId, object: object(sceneId, one) });
    }
    if (!items.length) continue;
    const converted = fields({
      id: record.id,
      at: record.at,
      items,
      links,
      cover,
      world: record.world && world(record.world),
      releaseScene: record.showcaseSceneId,
    });
    files.set(`removed/${record.id}.json`, { text: `${JSON.stringify(converted)}\n` });
  }

  for (const file of below("remarks/")) {
    if (!file.endsWith(".json")) continue;
    const remark = JSON.parse(source.read(file).toString("utf8")) as Remark;
    const picture = file.replace(/json$/, "png");
    const drawn = remark.picture && there.has(picture);
    if (drawn) copy(picture, picture);
    files.set(file, { text: `${JSON.stringify(convertRemark(remark, drawn, idOf))}\n` });
  }
  for (const [to, file] of files)
    if ("from" in file && !there.has(file.from))
      throw new Error(`${old.name}: ${file.from}, needed for ${to}, is gone.`);
  return { pack, files, leftOut };
}

function convertRemark(
  old: Remark,
  picture: boolean,
  idOf: (kind: string, name: string) => string,
): Item {
  const { view } = old;
  const scene = view?.kind === "scene" ? view.sceneId : undefined;
  const object = (id: string | undefined) => id && scene && idOf(`object ${scene}`, id);
  return fields({
    id: old.id,
    createdAt: old.createdAt,
    updatedAt: old.updatedAt,
    state: old.state,
    text: old.text,
    view:
      view &&
      fields({
        kind: view.kind,
        id: view.kind === "scene" ? view.sceneId : view.modelId,
        name: view.kind === "scene" ? view.scene : view.model,
        version: view.kind === "model" ? view.revisionId : undefined,
        camera: view.camera && convertCamera(view.camera),
      }),
    marks: old.marks.map((mark) => ({
      ...mark,
      ...(mark.pointsAt && {
        pointsAt: mark.pointsAt.map(({ instanceId, name, parts }) =>
          fields({ object: object(instanceId), name, parts }),
        ),
      }),
    })),
    picks: old.picks.map(({ modelId, model, objectId }) =>
      fields({ model: modelId, name: model, object: object(objectId) }),
    ),
    picture: flag(picture),
    answers: old.answers,
  });
}
