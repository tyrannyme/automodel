import type { Pack } from "../shared/pack.ts";
import { acceptanceSchema } from "../shared/model-review.ts";
import {
  attachmentSchema,
  packFilmSchema,
  shotSchema,
  validateAttachments,
  worldSchema,
} from "../shared/scene-shots.ts";
import { z } from "zod";

const reviewSchema = z.object({
  mode: z.enum(["ready", "blockout"]),
  revisionId: z.string(),
  verdict: z.enum(["ready", "revise"]),
  defects: z.array(z.string()),
  reviewer: z.string(),
  at: z.string(),
});

/** The name of something that was never checked, for a message. */
const called = (item: unknown) => {
  const name = (item as { name?: unknown } | null | undefined)?.name;
  return typeof name === "string" && name.trim()
    ? ` ${JSON.stringify(name.trim().slice(0, 80))}`
    : "";
};

/**
 * Takes out of a restored pack what a later save would refuse, or fail on, and that the pack
 * can do without. Returns what went, in words.
 */
export function leaveOutUnsavable(pack: Pack): string[] {
  const left: string[] = [];
  /** The items that pass, or undefined when there is no list. */
  const good = <T>(items: T[], check: (item: T) => boolean, what: (item: T) => string): T[] => {
    if (!Array.isArray(items)) {
      left.push(what(items));
      return [];
    }
    return items.filter((item) => check(item) || !left.push(what(item)));
  };

  for (const model of pack.models) {
    const of = ` of the model${called(model)}`;
    if (model.acceptance !== undefined && !acceptanceSchema.safeParse(model.acceptance).success) {
      delete model.acceptance;
      left.push(`the acceptance criteria${of}`);
    }
    if (model.reviews !== undefined)
      model.reviews = good(
        model.reviews,
        (review) => reviewSchema.safeParse(review).success,
        () => `a review${of}`,
      );
  }

  for (const scene of pack.scenes) {
    const of = ` of the scene${called(scene)}`;
    if (scene.shots !== undefined) {
      const ids = new Set<string>();
      scene.shots = good(
        scene.shots,
        (shot) =>
          shotSchema.safeParse(shot).success && !ids.has(shot.id) && ids.add(shot.id).size > 0,
        (shot) => `the shot${called(shot)}${of}`,
      );
    }
    const objects = new Map(scene.objects.map((object) => [object.id, object]));
    const loosened = detachBroken(scene.objects, objects);
    if (loosened)
      left.push(`what ${loosened === 1 ? "1 object" : `${loosened} objects`}${of} hung from`);
    if (scene.effects !== undefined)
      scene.effects = good(
        scene.effects,
        ({ set, effect, attach }) =>
          !!pack.effectSets?.some((item) => item.name === set && item.effects.includes(effect)) &&
          (!attach || objects.has(attach.to)),
        ({ effect }) => `the effect ${JSON.stringify(effect)}${of}`,
      );
  }

  if (pack.films !== undefined)
    pack.films = good(
      pack.films,
      (film) => packFilmSchema.safeParse(film).success,
      (film) => `the film${called(film)}`,
    );
  const { world } = pack;
  if (
    world !== undefined &&
    !(
      worldSchema.safeParse(world).success &&
      pack.scenes
        .find(({ id }) => id === world.sceneId)
        ?.shots?.some(({ id }) => id === world.shotId)
    )
  ) {
    delete pack.world;
    left.push("the pack's world");
  }
  return left;
}

type Objects = Pack["scenes"][number]["objects"];

/** Detaches the objects that hang from nothing or from themselves. They stay where they are. */
function detachBroken(objects: Objects, byId: Map<string, Objects[number]>): number {
  let detached = 0;
  const detach = (object: Objects[number]) => {
    delete object.attached;
    detached += 1;
  };
  for (const object of objects) {
    if (object.attached === undefined) continue;
    const { success, data } = attachmentSchema.safeParse(object.attached);
    if (!success || !byId.has(data.to)) detach(object);
  }
  const checked = new Set<string>();
  for (const object of objects) {
    const chain = new Set<string>();
    let at: Objects[number] | undefined = object;
    while (at?.attached && !checked.has(at.id)) {
      if (chain.has(at.id)) detach(at);
      else {
        chain.add(at.id);
        at = byId.get(at.attached.to);
      }
    }
    for (const id of chain) checked.add(id);
  }
  validateAttachments(objects);
  return detached;
}
