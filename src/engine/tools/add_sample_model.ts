import path from "node:path";
import { defineTool } from "../lib/define-tool.ts";
import { z } from "zod";
import { addFixture, getPack } from "../../main/store.ts";
import { sampleFixtures } from "../../shared/pack.ts";

export default defineTool({
  description:
    "Add one free Kenney Fantasy Town CC0 sample GLB to the pack for layout experiments. These are fixtures, not generated models. Available files: tree.glb, cart.glb, lantern.glb, rock-large.glb.",
  inputSchema: z.object({
    packId: z.string().uuid(),
    file: z.enum(["tree.glb", "cart.glb", "lantern.glb", "rock-large.glb"]),
  }),
  execute({ packId, file }) {
    const fixture = sampleFixtures.find((item) => item.file === file)!;
    addFixture(
      packId,
      file,
      path.resolve(process.env.CATKIT_APP_ROOT ?? process.cwd(), "fixtures"),
    );
    const pack = getPack(packId);
    return pack.models.findLast((model) => model.name === fixture.name);
  },
});
