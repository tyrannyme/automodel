import { defineTool } from "../lib/define-tool.ts";
import { z } from "zod";
import { addRevision, getPack, readPackModules } from "../../main/store.ts";
import { isPython, pythonRefused } from "../../shared/script-language.ts";
import { polyHavenUses, referenceImages } from "../lib/pack-references.ts";
import { previewSavedRevision, revisionOutput } from "../lib/model-preview.ts";
import { buildPalette } from "../lib/build-palette.ts";
import { requireWorld } from "../lib/world-picture.ts";
import { FleshTimeoutError, runFleshJob } from "../lib/flesh-job.ts";
import { importedModules, moduleVersions } from "../lib/pack-modules.ts";
import { badInput, notFound } from "../../shared/errors.ts";

/** What a script that builds or changes a model comes with. */
export const buildFields = {
  packId: z.string().uuid(),
  modelId: z.string().uuid(),
  note: z.string().min(1),
  paletteId: z.string().uuid().nullish(),
  referenceIds: z.array(z.string().uuid()).max(4).default([]),
  preview: z.boolean().default(true),
  world: z.boolean().nullish(),
};
/** Room for a whole figure with its clips. `guide/flesh.md` gives this number too. */
export const scriptCode = z.string().min(1).max(80_000);

export default defineTool({
  inputSchema: z.object({ ...buildFields, code: scriptCode }),
  async execute({ packId, modelId, note, code, referenceIds, preview, world, paletteId }, ctx) {
    if (world) requireWorld(packId);
    if (isPython(code)) throw pythonRefused();
    const pack = getPack(packId);
    const palette = buildPalette(pack, paletteId);
    const model = pack.models.find((item) => item.id === modelId);
    if (!model) throw notFound("Model not found. Create a planned model with plan_model first.");
    if (model.revisions.length) {
      throw badInput(
        "This model already has revisions. Use refine_model: edits to change its script, or code with rebuild: true to replace it.",
      );
    }
    const modules = readPackModules(packId);
    const started = performance.now();
    const result = await runFleshJob({
      name: model.name,
      code,
      ...(palette && { palette }),
      modules,
      references: referenceImages(packId, referenceIds),
      abortSignal: ctx.abortSignal,
    }).catch((cause: unknown) => {
      // A slow script isn't a broken one: its own message says what to do.
      if (cause instanceof FleshTimeoutError) throw cause;
      throw new Error(
        `Creation failed; no revision was saved. Correct the reported issue, then retry create_model for this planned model. ${cause instanceof Error ? cause.message : String(cause)}`,
        { cause },
      );
    });
    const took = Math.round(performance.now() - started);
    const used = importedModules(modules, result.report.modules);
    const updated = addRevision(packId, modelId, result.model, "flesh", note, {
      script: code,
      scriptBase: "empty",
      ...(result.vox && { vox: result.vox }),
      modules: used,
      ...(palette ? { paletteId: palette.id } : {}),
      referenceIds,
      ...polyHavenUses(packId, referenceIds),
      expectedSelectedRevisionId: null,
    });
    const saved = updated.models.find((item) => item.id === modelId)!;
    const inspection = await previewSavedRevision({
      packId,
      modelId,
      model: result.model,
      report: result.report,
      enabled: preview,
      world: world ?? preview,
      abortSignal: ctx.abortSignal,
    });
    return {
      modelId,
      revisionId: saved.selectedRevisionId,
      note,
      status: saved.status,
      revisionCount: saved.revisions.length,
      ...(moduleVersions(used) && { modules: moduleVersions(used) }),
      ...inspection,
      timingMs: { flesh: took, ...inspection.timingMs },
    };
  },
  show: revisionOutput,
});
