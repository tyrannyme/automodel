import { defineTool } from "../lib/define-tool.ts";
import { z } from "zod";
import { getPack } from "../../main/store.ts";
import { selectedRevision } from "../../shared/pack.ts";
import { playModelClips } from "../lib/playground.ts";
import { notFound } from "../../shared/errors.ts";

export default defineTool({
  description:
    "Play every animation clip of a model's selected version in CatKit's Model view, the three.js viewport the person sees, and return two rows of frames per clip, from the front three-quarter and from the side (times labelled), with measurements: how far parts move and turn from rest, the lowest point reached relative to the ground, and for looping clips how far the last pose is from the first. defects lists problems found by measurement. Judge the frames yourself too: parts must stay joined at their pivots, skinned meshes must bend smoothly without collapsing or leaving pieces behind, and each clip must read as its name. Marking an animated model ready runs this playback first.",
  inputSchema: z.object({
    packId: z.string().uuid(),
    modelId: z.string().uuid(),
  }),
  async execute({ packId, modelId }, ctx) {
    const model = getPack(packId).models.find((item) => item.id === modelId);
    const revision = model && selectedRevision(model);
    if (!revision) throw notFound("The model has no selected version.");
    return playModelClips(packId, modelId, revision.id, ctx.abortSignal);
  },
  show: ({ base64, ...playback }) => ({
    data: playback,
    images: [{ base64, mimeType: "image/png" }],
  }),
});
