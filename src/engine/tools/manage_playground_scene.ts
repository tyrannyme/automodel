import { defineTool } from "../lib/define-tool.ts";
import { z } from "zod";
import { updateScene } from "../../main/store.ts";
import { createEmptyScene, duplicateScene } from "../../shared/scene-management.ts";
import { badInput, CatkitError, notFound } from "../../shared/errors.ts";

const name = z.string().trim().min(1).max(80);
const sceneId = z
  .string()
  .uuid()
  .optional()
  .describe("The scene to copy or rename; a pack's only one if left out.");
export const manageSceneSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), packId: z.string().uuid(), name }),
  z.object({
    action: z.literal("duplicate"),
    packId: z.string().uuid(),
    sceneId,
    name,
  }),
  z.object({
    action: z.literal("rename"),
    packId: z.string().uuid(),
    sceneId,
    name,
  }),
]);

export default defineTool({
  inputSchema: manageSceneSchema,
  execute(input) {
    // Names are checked and the scene saved inside the pack's lock, so two
    // agents can't both create a scene of the same name.
    const { pack: saved, result: scene } = updateScene(
      input.packId,
      input.action === "create" ? undefined : input.sceneId,
      (found, pack) => {
        const source = input.action === "create" ? undefined : found;
        if (input.action !== "create" && !source)
          throw notFound("Playground scene not found in this pack.");
        if (input.action !== "create" && !input.sceneId && pack.scenes.length > 1)
          throw badInput(
            `Say which scene to ${input.action} with sceneId: the pack has ${pack.scenes.length}.`,
          );
        if (
          pack.scenes.some(
            (scene) =>
              scene.name.toLocaleLowerCase() === input.name.toLocaleLowerCase() &&
              !(input.action === "rename" && scene.id === source?.id),
          )
        )
          throw new CatkitError("conflict", "A scene with this name already exists in the pack.");
        const scene =
          input.action === "create"
            ? createEmptyScene(input.name)
            : input.action === "duplicate"
              ? duplicateScene(source!, input.name)
              : { ...source!, name: input.name };
        return { scene, result: scene };
      },
    );
    return {
      sceneId: scene.id,
      sceneName: scene.name,
      scenes: saved.scenes.map((item) => ({ id: item.id, name: item.name })),
    };
  },
});
