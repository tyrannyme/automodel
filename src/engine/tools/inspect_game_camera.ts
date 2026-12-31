import { z } from "zod";
import { getPack } from "../../main/store.ts";
import { selectedRevision } from "../../shared/pack.ts";
import { gameCameraSchema } from "../../shared/playground-agent.ts";
import { uuid } from "../../shared/schema-json.ts";
import { defineTool } from "../lib/define-tool.ts";
import { gameCameraSheet } from "../lib/playground.ts";
import { notFound } from "../../shared/errors.ts";

export default defineTool({
  description:
    "Inspect models through a game camera at low resolution, with nearest texture sampling and no anti-aliasing. One PNG, models in rows and distances in columns. Each panel looks straight at the model's centre from the front. Give vertical fov in degrees, distances in metres and panel width and height in pixels (default 640 by 360). Up to 4096 pixels per side and 4 megapixels for the sheet.",
  inputSchema: gameCameraSchema.extend({
    packId: uuid(),
    modelIds: z.array(uuid()).min(1).max(8),
  }),
  async execute({ packId, modelIds, ...camera }, ctx) {
    const { models } = getPack(packId);
    const paths: string[] = [];
    const rows = modelIds.map((modelId) => {
      const model = models.find((item) => item.id === modelId);
      const revision = model && selectedRevision(model);
      if (!model || !revision)
        throw notFound(`${model?.name ?? modelId} needs a selected GLB to inspect.`);
      paths.push(revision.path);
      return { modelId, name: model.name, revisionId: revision.id };
    });
    const base64 = await gameCameraSheet(
      { packId, paths, command: { type: "game-camera", ...camera } },
      ctx.abortSignal,
    );
    return { ...camera, rows, base64 };
  },
  show: ({ base64, ...layout }) => ({
    data: layout,
    images: [{ base64, mimeType: "image/png" }],
  }),
});
