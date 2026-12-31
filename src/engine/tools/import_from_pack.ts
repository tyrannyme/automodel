import { defineTool } from "../lib/define-tool.ts";
import { z } from "zod";
import { copyFromPack, getPack } from "../../main/store.ts";
import { packModuleName } from "../../shared/pack.ts";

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
      throw new Error("Name at least one module, palette or model to copy.");
    const copied = copyFromPack(packId, fromPackId, {
      ...(modules && { modules }),
      ...(paletteIds && { paletteIds }),
      ...(modelIds && { modelIds }),
    });
    return {
      from: { packId: fromPackId, name: getPack(fromPackId).name },
      ...copied,
      ...(copied.models.length && {
        next: "The copies belong to this pack now: change them with blender_refine_model, which runs their scripts on this pack's modules.",
      }),
    };
  },
});
