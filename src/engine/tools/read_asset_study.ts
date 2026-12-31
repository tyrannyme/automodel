import fs from "node:fs";
import path from "node:path";
import { defineTool } from "../lib/define-tool.ts";
import { z } from "zod";
import { currentInvocation } from "../context.ts";
import { withoutBlender } from "../lib/flesh-words.ts";

export default defineTool({
  description:
    "Read one curated low-poly field study with real measured geometry and a vision contact sheet. Kenney CC0 studies — cart: textured construction; chair: negative space/plain material; tree: profile economy; palette: actual Kenney color map and CatKit's reusable Blender palette/profile helper API. CatKit props with their authored job code — barrel: one profiled shell with palette bands; handcart: an assembly of plain parts with real gaps, and a one-line source edit. These references teach craft and are not project assets.",
  inputSchema: z.object({
    topic: z.enum(["cart", "chair", "tree", "palette", "barrel", "handcart"]),
  }),
  execute({ topic }) {
    const root = path.resolve(process.env.CATKIT_APP_ROOT ?? process.cwd(), "fixtures/studies");
    const guide = fs.readFileSync(path.join(root, `${topic}.md`), "utf8");
    return {
      topic,
      guide: currentInvocation()?.newModels === "flesh" ? withoutBlender(guide) : guide,
      base64: fs.readFileSync(path.join(root, `${topic}-sheet.png`)).toString("base64"),
    };
  },
  show: ({ base64, ...study }) => ({
    data: study,
    images: [{ base64, mimeType: "image/png" }],
  }),
});
