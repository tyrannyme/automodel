import { defineTool } from "../lib/define-tool.ts";
import { z } from "zod";
import { addModels } from "../../main/store.ts";
import { standInFile } from "../../shared/project-exports.ts";
import { TRIANGLE_BUDGET_RANGE } from "../../shared/triangle-budget.ts";

export default defineTool({
  inputSchema: z.object({
    packId: z.string().uuid(),
    models: z
      .array(
        z.object({
          name: z.string().min(1),
          brief: z.string().nullish(),
          folder: z
            .string()
            .nullish()
            .describe("e.g. Props/Market; null for the root. Subfolders nest under their parent."),
          tags: z.array(z.string()).nullish(),
          triangleBudget: z
            .number()
            .int()
            .min(TRIANGLE_BUDGET_RANGE[0])
            .max(TRIANGLE_BUDGET_RANGE[1])
            .nullish()
            .describe("Only when the brief states a limit; null uses the pack's budget."),
        }),
      )
      .min(1)
      .max(100),
  }),
  execute({ packId, models }) {
    const added = addModels(
      packId,
      models.map(({ name, brief, folder, tags, triangleBudget }) => ({
        name,
        brief: brief ?? "",
        ...(folder && { folder }),
        ...(tags && { tags }),
        ...(triangleBudget && { triangleBudget }),
      })),
    );
    return {
      planned: added.map(({ id, name, folder }) => {
        const exportsAs = standInFile(name);
        return { id, name, ...(folder && { folder }), ...(exportsAs && { exportsAs }) };
      }),
    };
  },
});
