import { defineTool } from "../lib/define-tool.ts";
import { z } from "zod";
import { getPack, readAsset } from "../../main/store.ts";
import { badInput, notFound } from "../../shared/errors.ts";

export default defineTool({
  description:
    "View a stored pack or model reference image. Returns the image as vision input, with its scope and notes. Use IDs from pack_context; a reference path or name alone does not show its pixels.",
  inputSchema: z.object({
    packId: z.string().uuid(),
    referenceId: z.string().uuid(),
  }),
  execute({ packId, referenceId }) {
    const pack = getPack(packId);
    const owner = pack.models.find((model) =>
      model.references.some((reference) => reference.id === referenceId),
    );
    const reference = [...pack.references, ...(owner?.references ?? [])].find(
      (item) => item.id === referenceId,
    );
    if (!reference) throw notFound("Reference not found in this pack.");
    const dataUrl = readAsset(packId, reference.path);
    const match = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/s.exec(dataUrl);
    if (!match) throw badInput("Reference is not a supported image.");
    return {
      referenceId,
      name: reference.name,
      note: reference.note,
      scope: owner ? `model: ${owner.name}` : "pack",
      mediaType: match[1]!,
      base64: match[2]!,
    };
  },
  show: ({ base64, mediaType, ...reference }) => ({
    data: reference,
    images: [{ base64, mimeType: mediaType }],
  }),
});
