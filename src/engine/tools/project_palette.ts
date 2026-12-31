import { defineTool } from "../lib/define-tool.ts";
import { z } from "zod";
import { getPack, savePalette } from "../../main/store.ts";
import { projectPaletteSchema } from "../../shared/project-palette.ts";

export default defineTool({
  inputSchema: z.object({ packId: z.string().uuid(), palette: projectPaletteSchema.nullish() }),
  execute({ packId, palette }) {
    const pack = palette ? savePalette(packId, palette) : getPack(packId);
    return { palettes: pack.palettes ?? [] };
  },
});
