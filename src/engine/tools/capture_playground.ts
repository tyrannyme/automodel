import { defineTool } from "../lib/define-tool.ts";
import { z } from "zod";
import { getPack, saveCapture, saveFilm } from "../../main/store.ts";
import { findNamed } from "../names.ts";
import { callFilm, callPlayground, callShot, filmView, playgroundView } from "../lib/playground.ts";
import { uuid } from "../../shared/schema-json.ts";
import { badInput, notFound } from "../../shared/errors.ts";

export default defineTool({
  inputSchema: z.object({
    packId: uuid(),
    sceneId: uuid().optional(),
    shot: z
      .string()
      .min(1)
      .optional()
      .describe("A saved shot's name, instead of the scene's camera."),
    width: z.number().int().min(64).max(4096).optional().describe("Default 1280, or the shot's."),
    height: z.number().int().min(64).max(4096).optional().describe("Default 960, or the shot's."),
    format: z
      .enum(["png", "webm", "gif"])
      .optional()
      .describe("Default png. A GIF is far larger than a WebM: film it smaller."),
  }),
  async execute({ packId, sceneId, shot: wanted, format = "png", ...size }, ctx) {
    const pack = getPack(packId);
    const scene = sceneId ? pack.scenes.find((scene) => scene.id === sceneId) : pack.scenes[0];
    if (!scene) throw notFound("Playground scene not found in this pack.");
    const shot = wanted === undefined ? undefined : findNamed(wanted, scene.shots ?? [], "shot");
    const width = size.width ?? shot?.width ?? 1280;
    const height = size.height ?? shot?.height ?? 960;
    if (format !== "png") {
      if (!shot?.film)
        throw badInput(
          `${shot ? `${shot.name} has no film` : "Name the shot to film"}: set one with set_playground_camera's shot.film.`,
        );
      if (width > 1920 || height > 1080) throw badInput("Films can be up to 1920 × 1080.");
      const { bytes, ...film } = await callFilm(
        { packId, sceneId: scene.id, shot: { ...shot, width, height, film: shot.film }, format },
        ctx.abortSignal,
      );
      const saved = saveFilm(packId, bytes!, format, {
        name: shot.name,
        sceneId: scene.id,
        shotId: shot.id,
        seconds: film.seconds,
      });
      return {
        film: { shot: shot.name, ...saved, megabytes: +(bytes!.length / 1e6).toFixed(2) },
        ...filmView(film),
        base64: film.sheet,
      };
    }
    const result = shot
      ? {
          ...(await callShot(
            packId,
            scene.id,
            { width, height, camera: shot.camera, trace: true },
            ctx.abortSignal,
          )),
          shot: shot.name,
          ...(shot.film && {
            note: 'A still shows the scene, not the film: figures stand in the pose each object has. format: "webm" saves the film.',
          }),
        }
      : await callPlayground(packId, scene.id, { type: "capture", width, height }, ctx.abortSignal);
    ctx.abortSignal?.throwIfAborted();
    const saved = saveCapture(packId, result.base64, scene.id);
    return { ...result, path: saved.captures.at(-1)! };
  },
  show: ({ base64, ...capture }) => ({
    data: "scene" in capture ? playgroundView(capture) : capture,
    images: [{ base64, mimeType: "image/png" }],
  }),
});
