import { defineTool } from "../lib/define-tool.ts";
import { z } from "zod";
import { getPack, readModelBytes, readPackModules } from "../../main/store.ts";
import { selectedRevision } from "../../shared/pack.ts";
import { isPython, pythonRefused } from "../../shared/script-language.ts";
import { compactReport } from "../lib/model-preview.ts";
import { runFleshJob } from "../lib/flesh-job.ts";
import { scriptCode } from "./create_model.ts";
import { notFound } from "../../shared/errors.ts";

export default defineTool({
  inputSchema: z.object({
    packId: z.string().uuid(),
    modelId: z.string().uuid(),
    code: scriptCode,
  }),
  async execute({ packId, modelId, code }, ctx) {
    const model = getPack(packId).models.find((item) => item.id === modelId);
    const revision = model && selectedRevision(model);
    if (!revision) throw notFound("This model needs a selected revision to read.");
    if (isPython(code)) throw pythonRefused();
    const started = performance.now();
    const { report } = await runFleshJob({
      name: model.name,
      code,
      model: readModelBytes(packId, modelId),
      modules: readPackModules(packId),
      abortSignal: ctx.abortSignal,
    });
    const { printed, ...geometry } = compactReport(report);
    return {
      modelId,
      revisionId: revision.id,
      printed: printed ?? "(nothing printed)",
      geometry,
      timingMs: { flesh: Math.round(performance.now() - started) },
    };
  },
});
