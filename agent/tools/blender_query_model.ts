import { defineTool } from "../lib/define-tool.ts";
import { z } from "zod";
import {
  getPack,
  readModelBytes,
  readPackModules,
  readRevisionBlendBytes,
  readRevisionVoxBytes,
} from "../../src/main/store.ts";
import { selectedRevision } from "../../src/shared/pack.ts";
import { compactBlenderReport } from "../lib/blender-preview.ts";
import { runBlenderJob } from "../lib/blender-job.ts";
import { runFleshJob } from "../lib/flesh-job.ts";
import { modulesFor } from "../lib/pack-modules.ts";
import { revisionEngine, scriptEngine } from "../../src/shared/script-language.ts";
import { readablePack } from "../lib/pack-access.ts";

export default defineTool({
  description:
    "Read the selected model in an isolated Blender scene without saving anything: run Python that prints what you need (object names, dimensions, vertex positions, materials) and get the printed text back. catkit_scene holds the same objects blender_refine_model would edit, and the code can import the pack's modules. Use this instead of saving a revision or raising an exception just to read data.",
  inputSchema: z.object({
    packId: z.string().uuid(),
    modelId: z.string().uuid(),
    userPrompt: z.string().min(1).describe("The user's request, verbatim."),
    code: z
      .string()
      .min(1)
      .max(20_000)
      .describe("Blender Python (Z-up) that prints; changes are discarded."),
  }),
  async execute({ packId, modelId, userPrompt, code }, ctx) {
    readablePack(packId);
    const model = getPack(packId).models.find((item) => item.id === modelId);
    const revision = model && selectedRevision(model);
    if (!revision) throw new Error("This model needs a selected revision to read.");
    const modules = readPackModules(packId);
    // Flesh reads any GLB, so a question in TypeScript is its to answer, whatever made the model.
    const engine = scriptEngine(code);
    if (engine === "blender" && revisionEngine(revision) === "flesh")
      throw new Error(
        `${model.name} was made with Flesh, so there is no Blender scene to ask in Python. Ask in TypeScript: import model, { parts, clips, bones } from "model"; console.log(parts, model.Lid.bounds). model has every part's shape by name.`,
      );
    if (engine === "flesh") {
      const started = performance.now();
      const { report } = await runFleshJob({
        name: model.name,
        code,
        model: readModelBytes(packId, modelId),
        modules: modulesFor("flesh", modules),
        foreign: Object.keys(modulesFor("blender", modules)),
        abortSignal: ctx.abortSignal,
      });
      const { printed, ...geometry } = compactBlenderReport(report);
      return {
        modelId,
        revisionId: revision.id,
        printed: printed ?? "(nothing printed)",
        geometry,
        timingMs: { flesh: Math.round(performance.now() - started) },
      };
    }
    const sourceVox = readRevisionVoxBytes(packId, modelId, revision.id);
    const started = performance.now();
    const result = await runBlenderJob({
      ...(revision.blendPath
        ? { sourceBlend: readRevisionBlendBytes(packId, modelId, revision.id) }
        : { input: readModelBytes(packId, modelId) }),
      ...(sourceVox && { sourceVox }),
      code,
      // The pack's modules, as create and refine serve them, so a query can import them.
      modules: modulesFor("blender", modules),
      userPrompt,
      exportModel: false,
      abortSignal: ctx.abortSignal,
    });
    const { printed, ...geometry } = compactBlenderReport(result.report);
    return {
      modelId,
      revisionId: revision.id,
      printed: printed ?? "(nothing printed)",
      geometry,
      timingMs: { blender: Math.round(performance.now() - started) },
    };
  },
});
