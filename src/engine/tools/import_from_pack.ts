import { defineTool } from "../lib/define-tool.ts";
import { z } from "zod";
import { copyFromPack, getPack } from "../../main/store.ts";
import { packModuleName } from "../../shared/pack.ts";
import { badInput, notFound } from "../../shared/errors.ts";

export default defineTool({
  inputSchema: z.object({
    packId: z.string().uuid().describe("This thread's pack, which receives the copies."),
    fromPackId: z.string().uuid().describe("The mentioned pack to copy from."),
    modules: z
      .array(z.string().regex(packModuleName))
      .max(24)
      .nullish()
      .describe("Names of pack modules to copy; null for none."),
    paletteIds: z
      .array(z.string().uuid())
      .max(16)
      .nullish()
      .describe("Palette IDs to copy; null for none."),
    modelIds: z
      .array(z.string().uuid())
      .max(48)
      .nullish()
      .describe("Model IDs to copy; null for none."),
  }),
  execute({ packId, fromPackId, modules, paletteIds, modelIds }) {
    if (!modules?.length && !paletteIds?.length && !modelIds?.length)
      throw badInput("Name at least one module, palette or model to copy.");
    if (packId === fromPackId)
      throw badInput("Copy from another pack; this pack already has its own items.");
    const source = getPack(fromPackId);
    const items = [
      ["module", modules, source.modules?.map(({ name }) => name)],
      ["palette", paletteIds, source.palettes?.map(({ id }) => id)],
      ["model", modelIds, source.models.map(({ id }) => id)],
    ] as const;
    for (const [kind, wanted, there] of items) {
      const missing = wanted?.find((item) => !there?.includes(item));
      if (missing !== undefined) throw notFound(`${source.name} has no ${kind} ${missing}.`);
    }
    const copied = copyFromPack(packId, fromPackId, {
      ...(modules && { modules }),
      ...(paletteIds && { paletteIds }),
      ...(modelIds && { modelIds }),
    });
    return {
      from: { packId: fromPackId, name: source.name },
      ...copied,
      ...(copied.models.length && {
        next: "The copies belong to this pack now: change them with refine_model, which runs their scripts on this pack's modules.",
      }),
    };
  },
});
