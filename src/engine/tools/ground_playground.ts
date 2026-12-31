import { defineTool } from "../lib/define-tool.ts";
import { z } from "zod";
import { getPack } from "../../main/store.ts";
import { callPlayground, playgroundView, quickLook } from "../lib/playground.ts";
import { notFound } from "../../shared/errors.ts";

export const groundInputSchema = z
  .object({
    packId: z.string().uuid(),
    sceneId: z.string().uuid().optional(),
    objectIds: z.array(z.string().uuid()).min(1).max(1000).optional(),
  })
  .strict()
  .refine(
    (input) => !input.objectIds || new Set(input.objectIds).size === input.objectIds.length,
    "Ground object IDs must be unique.",
  );

export default defineTool({
  description:
    "Place scene objects on the solid terrain or surrounding floor using their actual loaded world bounds. Omit objectIds to ground every object, or provide specific instance IDs. Preserves X/Z, rotation and scale; saves the adjusted Y positions. Returns a fresh live image, camera and scene bounds so you can inspect the result in one call; use playground_context for per-object bounds. Omitted sceneId uses the first scene.",
  inputSchema: groundInputSchema,
  async execute({ packId, sceneId, objectIds }, ctx) {
    const pack = getPack(packId);
    const scene = sceneId ? pack.scenes.find((item) => item.id === sceneId) : pack.scenes[0];
    if (!scene) throw notFound("Playground scene not found in this pack.");
    for (const id of objectIds ?? []) {
      if (!scene.objects.some((object) => object.id === id))
        throw notFound(`Unknown scene object: ${id}`);
    }
    return await callPlayground(packId, scene.id, { type: "ground", objectIds }, ctx.abortSignal);
  },
  show: ({ base64, ...preview }) => ({
    data: { ...playgroundView(preview), ...quickLook(preview) },
    images: [{ base64, mimeType: "image/png" }],
  }),
});
