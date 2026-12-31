import { defineTool } from "../lib/define-tool.ts";
import { z } from "zod";
import { getPack, readAsset } from "../../main/store.ts";
import { notFound } from "../../shared/errors.ts";

export default defineTool({
  description:
    "View a saved capture or a person's annotated view. Use a capture path from pack_context or capture_playground; this reads the saved image without changing the scene.",
  inputSchema: z.object({
    packId: z.string().uuid(),
    path: z
      .string()
      .min(1)
      .describe("Exact relative path of a capture, annotated view or pasted image in this pack."),
  }),
  execute({ packId, path }) {
    const pack = getPack(packId);
    if (![...pack.captures, ...(pack.annotations ?? []), ...(pack.chatImages ?? [])].includes(path))
      throw notFound("Capture not found in this pack.");
    const match = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/s.exec(readAsset(packId, path));
    if (!match) throw new Error("Capture is not a PNG, JPEG or WebP image.");
    return { packId, path, mediaType: match[1]!, base64: match[2]! };
  },
  show: ({ base64, mediaType, ...capture }) => ({
    data: capture,
    images: [{ base64, mimeType: mediaType }],
  }),
});
