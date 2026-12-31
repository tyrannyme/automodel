import { getPack, readAsset } from "../../main/store.ts";
import type { PolyHavenUse } from "../../shared/polyhaven.ts";
import { badInput, notFound } from "../../shared/errors.ts";

/** An image a script gets, by the ID of its reference. */
export interface ScriptImage {
  name: string;
  bytes: Buffer;
  extension: string;
}

/** What a model has of Poly Haven's: what it had, and the textures among the images its script was given. */
export function polyHavenUses(packId: string, referenceIds: string[], had: PolyHavenUse[] = []) {
  const pack = getPack(packId);
  const given = [...pack.references, ...pack.models.flatMap((model) => model.references)].flatMap(
    ({ id, polyhaven }) => (polyhaven && referenceIds.includes(id) ? [polyhaven] : []),
  );
  // A texture's colour, normal and other maps are one source.
  const uses = new Map([...had, ...given].map((use) => [`${use.type} ${use.id}`, use]));
  return uses.size ? { polyhaven: [...uses.values()] } : {};
}

/** The images of reference IDs, from this pack only. */
export function referenceImages(packId: string, referenceIds: string[]) {
  const pack = getPack(packId);
  const available = [...pack.references, ...pack.models.flatMap((model) => model.references)];
  const result: Record<string, ScriptImage> = {};
  for (const id of referenceIds) {
    const reference = available.find((item) => item.id === id);
    if (!reference) throw notFound(`Reference ${id} does not belong to this pack.`);
    const match = /^data:image\/(png|jpeg|webp);base64,(.+)$/s.exec(
      readAsset(packId, reference.path),
    );
    if (!match) throw badInput(`Reference ${id} is not a supported image.`);
    result[id] = {
      name: reference.name,
      bytes: Buffer.from(match[2]!, "base64"),
      extension: match[1] === "jpeg" ? ".jpg" : `.${match[1]}`,
    };
  }
  return result;
}
