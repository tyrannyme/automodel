import { defineTool } from "../lib/define-tool.ts";
import { z } from "zod";
import { saveWorkCheckpoint } from "../../main/store.ts";
import { workCheckpointSchema } from "../../shared/work-checkpoint.ts";

export default defineTool({
  description:
    "Replace the pack's work checkpoint at a meaningful milestone or before a pause, for whoever continues the work. Preserve the person's objective, verified progress with asset/scene IDs, concrete next steps, and unresolved visual or technical issues. It is working memory, not proof that an asset passed review. Keep it concise and current.",
  inputSchema: workCheckpointSchema.extend({ packId: z.string().uuid() }),
  execute({ packId, ...checkpoint }) {
    return saveWorkCheckpoint(packId, checkpoint);
  },
});
