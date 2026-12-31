import type { Pack } from "../../shared/pack.ts";
import { notFound } from "../../shared/errors.ts";

/**
 * The palette a script gets as `palette`: the one asked for, else the one the model was
 * built with, else the pack's only one. A pack with several leaves the choice to the caller.
 */
export function buildPalette(
  { palettes = [] }: Pick<Pack, "palettes">,
  asked?: string | null,
  previous?: string,
) {
  const find = (id?: string | null) => palettes.find((item) => item.id === id);
  if (asked && !find(asked)) throw notFound("Project palette not found.");
  return find(asked) ?? find(previous) ?? (palettes.length === 1 ? palettes[0] : undefined);
}
