import fs from "node:fs";
import type {
  Pack,
  PackDocument,
  PackHdri,
  PackModel,
  PlaygroundScene,
  ReferenceImage,
  SceneGroup,
  SceneObject,
} from "../shared/pack.ts";
import type { ProjectPalette } from "../shared/project-palette.ts";
import { CatkitError } from "../shared/errors.ts";
import { carryPieces } from "../shared/scene-fit.ts";
import { tidyGroups } from "../shared/scene-groups.ts";
import { readDisposable, writeJson } from "./json-file.ts";
import { editPack, packFile } from "./store.ts";

/** What to take out of a pack: IDs, and paths for skies and captures. */
export interface Removal {
  modelIds?: readonly string[];
  sceneIds?: readonly string[];
  paletteIds?: readonly string[];
  referenceIds?: readonly string[];
  documentIds?: readonly string[];
  skies?: readonly string[];
  captures?: readonly string[];
}

type Placed<T> = { index: number; item: T };

/** What a removed model took out of one scene that stayed. */
interface TakenPieces {
  sceneId: string;
  objects: Placed<SceneObject>[];
  groups: SceneGroup[];
  effects: NonNullable<PlaygroundScene["effects"]>;
  /** Pieces that stood on a removed one, as they were. */
  held: SceneObject[];
}

/** One removal: `removed/ID.json` in the pack, with all it takes to put everything back. */
export interface RemovalRecord {
  id: string;
  at: string;
  models: Placed<PackModel>[];
  scenes: Placed<PlaygroundScene>[];
  palettes: Placed<ProjectPalette>[];
  references: (Placed<ReferenceImage> & { modelId?: string })[];
  documents: Placed<PackDocument>[];
  skies: Placed<PackHdri>[];
  captures: (Placed<string> & { name?: string; sceneId?: string; cover?: true })[];
  pieces: TakenPieces[];
  /** Captures that stay, of scenes that went. */
  captureScenes: Record<string, string>;
  world?: Pack["world"];
  showcaseSceneId?: string;
}

const recordFile = (packId: string, id: string) => packFile(packId, `removed/${id}.json`);

/** Takes the items whose key is wanted out of a list, with their places. */
function take<T>(
  list: T[] | undefined,
  wanted: readonly string[] | undefined,
  key: (item: T) => string,
  kind: string,
): Placed<T>[] {
  if (!wanted?.length) return [];
  const keys = new Set(wanted);
  const taken = (list ?? []).flatMap((item, index) =>
    keys.has(key(item)) ? [{ index, item }] : [],
  );
  const found = new Set(taken.map(({ item }) => key(item)));
  const missing = [...keys].find((one) => !found.has(one));
  if (missing) throw new CatkitError("not_found", `The pack has no ${kind} ${missing}.`);
  for (const { index } of taken.toReversed()) list!.splice(index, 1);
  return taken;
}

const byId = (item: { id: string }) => item.id;

function takePieces(scene: PlaygroundScene, gone: ReadonlySet<string>) {
  const objects = scene.objects.flatMap((item, index) =>
    gone.has(item.modelId) ? [{ index, item }] : [],
  );
  if (!objects.length) return undefined;
  const removed = new Set(objects.map(({ item }) => item.id));
  const after = tidyGroups(
    carryPieces(scene, {
      ...scene,
      objects: scene.objects.filter((object) => !removed.has(object.id)),
    }),
  );
  const groups = new Set(after.groups?.map(byId));
  const effects = new Set(after.effects);
  const pieces: TakenPieces = {
    sceneId: scene.id,
    objects,
    groups: (scene.groups ?? []).filter(({ id }) => !groups.has(id)),
    effects: (scene.effects ?? []).filter((effect) => !effects.has(effect)),
    held: scene.objects.filter(
      ({ id, attached }) => attached && removed.has(attached.to) && !removed.has(id),
    ),
  };
  return { after, pieces };
}

/** Takes items out of a pack. Their files stay, and restoreRemoved puts them back. */
export function removeFromPack(packId: string, removal: Removal): RemovalRecord {
  const id = crypto.randomUUID();
  try {
    return editPack(packId, (pack) => {
      const scenes = take(pack.scenes, removal.sceneIds, byId, "scene");
      if (scenes.length && !pack.scenes.length)
        throw new CatkitError("bad_input", "Keep at least one scene in the pack.");
      const references: RemovalRecord["references"] = [];
      const wanted = new Set(removal.referenceIds);
      for (const owner of [undefined, ...pack.models]) {
        const list = (owner ?? pack).references;
        const here = list.map(byId).filter((one) => wanted.delete(one));
        for (const taken of take(list, here, byId, "reference"))
          references.push({ ...taken, ...(owner && { modelId: owner.id }) });
      }
      const [missing] = wanted;
      if (missing) throw new CatkitError("not_found", `The pack has no reference ${missing}.`);
      const models = take(pack.models, removal.modelIds, byId, "model");
      const gone = new Set(models.map(({ item }) => item.id));
      const pieces: TakenPieces[] = [];
      pack.scenes = pack.scenes.map((scene) => {
        const taken = takePieces(scene, gone);
        if (taken) pieces.push(taken.pieces);
        return taken?.after ?? scene;
      });
      const skies = take(pack.hdris, removal.skies, (sky) => sky.path, "sky");
      const lit = new Set(skies.map(({ item }) => item.path));
      const user = pack.scenes.find(({ environment }) => lit.has(environment?.hdri?.path ?? ""));
      if (user)
        throw new CatkitError(
          "bad_input",
          `${user.name} is lit by a sky you are removing.`,
          "Give that scene another sky first.",
        );
      if (!pack.hdris?.length) delete pack.hdris;
      const captures = take(pack.captures, removal.captures, String, "capture").map((taken) => {
        const { item } = taken;
        const [name, sceneId] = [pack.captureNames?.[item], pack.captureScenes?.[item]];
        const cover = pack.coverCapture === item;
        delete pack.captureNames?.[item];
        delete pack.captureScenes?.[item];
        if (cover) delete pack.coverCapture;
        return {
          ...taken,
          ...(name && { name }),
          ...(sceneId && { sceneId }),
          ...(cover && { cover }),
        };
      });
      const left = new Set(scenes.map(({ item }) => item.id));
      const captureScenes = Object.fromEntries(
        Object.entries(pack.captureScenes ?? {}).filter(([, sceneId]) => left.has(sceneId)),
      );
      for (const capture of Object.keys(captureScenes)) delete pack.captureScenes![capture];
      const record: RemovalRecord = {
        id,
        at: new Date().toISOString(),
        models,
        scenes,
        palettes: take(pack.palettes, removal.paletteIds, byId, "palette"),
        references,
        documents: take(pack.documents, removal.documentIds, byId, "document"),
        skies,
        captures,
        pieces,
        captureScenes,
      };
      if (pack.world && left.has(pack.world.sceneId)) {
        record.world = pack.world;
        delete pack.world;
      }
      if (pack.showcaseSceneId && left.has(pack.showcaseSceneId)) {
        record.showcaseSceneId = pack.showcaseSceneId;
        delete pack.showcaseSceneId;
      }
      // Before the pack: a removal that is saved can always be undone.
      writeJson(recordFile(packId, id), record);
      return record;
    });
  } catch (error) {
    fs.rmSync(recordFile(packId, id), { force: true });
    throw error;
  }
}

/** Puts items back near where they were, without any that are there again. */
function putBack<T>(list: T[], placed: readonly Placed<T>[], key: (item: T) => string): void {
  const there = new Set(list.map(key));
  for (const { index, item } of placed)
    if (!there.has(key(item))) list.splice(Math.min(index, list.length), 0, item);
}

const samePlace = (a: SceneObject, b: SceneObject) =>
  JSON.stringify([a.position, a.rotation, a.scale]) ===
  JSON.stringify([b.position, b.rotation, b.scale]);

function returnPieces(scene: PlaygroundScene, pieces: TakenPieces): PlaygroundScene {
  const objects = [...scene.objects];
  putBack(objects, pieces.objects, byId);
  const held = new Map(pieces.held.map((object) => [object.id, object]));
  const groups = [...(scene.groups ?? [])];
  putBack(
    groups,
    pieces.groups.map((item) => ({ index: groups.length, item })),
    byId,
  );
  return {
    ...scene,
    // A piece that moved since no longer stands where it was attached.
    objects: objects.map((object) => {
      const before = held.get(object.id);
      return before?.attached && !object.attached && samePlace(before, object)
        ? { ...object, attached: before.attached }
        : object;
    }),
    ...(groups.length && { groups }),
    ...(pieces.effects.length && { effects: [...(scene.effects ?? []), ...pieces.effects] }),
  };
}

/** A scene as it can be now: without copies of models, or a sky, that went since. */
function fitting(pack: Pack, scene: PlaygroundScene): PlaygroundScene {
  const models = new Set(pack.models.map(byId));
  const kept = scene.objects.filter(({ modelId }) => models.has(modelId));
  const here = new Set(kept.map(byId));
  const next = tidyGroups(
    carryPieces(scene, {
      ...scene,
      objects: kept.map((object) => {
        if (!object.attached || here.has(object.attached.to)) return object;
        const { attached: _attached, ...rest } = object;
        return rest;
      }),
    }),
  );
  const sky = next.environment?.hdri?.path;
  if (!sky || pack.hdris?.some(({ path }) => path === sky)) return next;
  const { hdri: _hdri, ...environment } = next.environment!;
  return { ...next, environment };
}

/** The pack's removals that can be undone, latest first. */
export function removals(packId: string): RemovalRecord[] {
  let names: string[];
  try {
    names = fs.readdirSync(packFile(packId, "removed"));
  } catch {
    return [];
  }
  return names
    .filter((name) => /^[a-f0-9-]{36}\.json$/.test(name))
    .flatMap((name) => {
      const record = readDisposable(packFile(packId, `removed/${name}`)) as
        | RemovalRecord
        | undefined;
      return record?.id ? [record] : [];
    })
    .sort((a, b) => b.at.localeCompare(a.at));
}

/** Undoes a removal: the one with this ID, or the latest. */
export function restoreRemoved(packId: string, removalId?: string): RemovalRecord {
  const restored = editPack(packId, (pack) => {
    const record = removals(packId).find(({ id }) => !removalId || id === removalId);
    if (!record)
      throw new CatkitError(
        "not_found",
        removalId
          ? `This pack has no removal ${removalId}.`
          : "Nothing was removed from this pack.",
      );
    putBack(pack.models, record.models, byId);
    if (record.palettes.length) putBack((pack.palettes ??= []), record.palettes, byId);
    if (record.documents.length) putBack((pack.documents ??= []), record.documents, byId);
    if (record.skies.length) putBack((pack.hdris ??= []), record.skies, (sky) => sky.path);
    for (const reference of record.references) {
      const owner = reference.modelId
        ? pack.models.find(({ id }) => id === reference.modelId)
        : pack;
      if (owner) putBack(owner.references, [reference], byId);
    }
    const pieces = new Map(record.pieces.map((taken) => [taken.sceneId, taken]));
    pack.scenes = pack.scenes.map((scene) => {
      const taken = pieces.get(scene.id);
      return taken ? fitting(pack, returnPieces(scene, taken)) : scene;
    });
    putBack(
      pack.scenes,
      record.scenes.map(({ index, item }) => ({ index, item: fitting(pack, item) })),
      byId,
    );
    putBack(pack.captures, record.captures, String);
    const scenes = new Set(pack.scenes.map(byId));
    for (const { item, name, sceneId, cover } of record.captures) {
      if (name) (pack.captureNames ??= {})[item] = name;
      if (sceneId && scenes.has(sceneId)) (pack.captureScenes ??= {})[item] = sceneId;
      if (cover) pack.coverCapture ??= item;
    }
    for (const [capture, sceneId] of Object.entries(record.captureScenes))
      if (pack.captures.includes(capture)) (pack.captureScenes ??= {})[capture] = sceneId;
    if (record.world) pack.world ??= record.world;
    if (record.showcaseSceneId) pack.showcaseSceneId ??= record.showcaseSceneId;
    return record;
  });
  // After the pack: until it is saved, the record is all there is of what went.
  fs.rmSync(recordFile(packId, restored.id), { force: true });
  return restored;
}
