import { getPack, readEffects } from "../../main/store.ts";
import { notFound } from "../../shared/errors.ts";
import type { EffectSet } from "../../shared/effects.ts";

/** A pack's effect set, at the version asked for or its current one. */
export function savedEffects(packId: string, set: string, version?: string): EffectSet {
  const sets = getPack(packId).effectSets ?? [];
  if (!version && !sets.some(({ name }) => name === set))
    throw notFound(
      `Unknown effect set ${set}.`,
      `The pack's sets: ${sets.map(({ name }) => name).join(", ") || "none"}.`,
    );
  try {
    return readEffects(packId, set, version);
  } catch (error) {
    if (version && (error as NodeJS.ErrnoException).code === "ENOENT")
      throw notFound(`Effect set ${set} has no version ${version}.`);
    throw error;
  }
}
