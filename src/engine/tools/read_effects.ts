import { starterMount } from "../../shared/starter-effects.ts";
import { z } from "zod";
import { defineTool } from "../lib/define-tool.ts";
import { getPack } from "../../main/store.ts";
import { effectEditSchema, effectName } from "../../shared/effects.ts";
import { savedEffects } from "../lib/saved-effects.ts";
import { notFound } from "../../shared/errors.ts";
export default defineTool({
  description:
    "Page through effect sets or their named rows. Specify effect to read its emitters in pages.",
  inputSchema: z.object({
    packId: z.string().uuid(),
    sceneId: z.string().uuid().optional().describe("Page through effect placements in this scene."),
    set: effectEditSchema.shape.set.optional(),
    effect: effectName.optional(),
    version: effectEditSchema.shape.restore,
    offset: z.number().int().nonnegative().default(0),
  }),
  execute({ packId, set, effect, offset, version, sceneId }) {
    const page = (rows: unknown[]) => ({
      total: rows.length,
      offset,
      rows: rows.slice(offset, offset + 20),
    });
    const pack = getPack(packId);
    if (sceneId) {
      const scene = pack.scenes.find((s) => s.id === sceneId);
      if (!scene) throw notFound("Playground scene not found in this pack.");
      return page(scene.effects ?? []);
    }
    const sets = pack.effectSets ?? [];
    if (!set)
      return page(sets.map((s) => ({ set: s.name, version: s.version, count: s.effects.length })));
    const table = savedEffects(packId, set, version);
    if (effect) {
      const row = table.effects[effect];
      if (!row?.emit) throw notFound(`Unknown effect ${effect}.`);
      const { emit, ...fields } = row;
      return {
        ...fields,
        mount: starterMount(table, effect),
        review: sets.find((s) => s.name === set && (!version || s.version === version))?.reviews?.[
          effect
        ],
        ...page(emit),
      };
    }
    return {
      version: version ?? sets.find((s) => s.name === set)?.version,
      ...page([
        ...Object.entries(table.effects).map(([name, { emit, ...row }]) => ({
          effect: name,
          mount: starterMount(table, name),
          ...row,
          emitters: emit.length,
        })),
        ...Object.entries(table.kinds).map(([kind, row]) => ({ kind, ...row })),
      ]),
    };
  },
});
