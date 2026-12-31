import { gzipSync } from "node:zlib";
import { defineTool } from "../lib/define-tool.ts";
import { currentInvocation } from "../context.ts";
import { savedEffects } from "../lib/saved-effects.ts";
import { effectRows, effectText, previewSchema } from "../../shared/effects.ts";

export default defineTool({
  description:
    "Play saved effects on dark and light at 640×360. Return frame strips, video paths, counts, coverage and warnings. Use a moving mount for trails, or speed for a fast one.",
  inputSchema: previewSchema,
  async execute({ packId, set, effects, ...options }) {
    const source = savedEffects(packId, set);
    const invocation = currentInvocation();
    if (!invocation?.effects) throw new Error("Preview needs a running renderer");
    const previews = [];
    for (const effect of effects) {
      const table = effectRows(source, effect);
      const packedBytes = gzipSync(effectText(table)).length;
      for (const light of [false, true]) {
        const result = await invocation.effects({ ...options, effect, table, light });
        previews.push({ effect, light, packedBytes, ...result });
      }
      invocation.progress(previews.length / 2, effects.length, effect);
    }
    return { set, previews };
  },
  show: ({ set, previews }) => ({
    data: { set, previews: previews.map(({ strip: _strip, ...info }) => info) },
    images: previews.map(({ strip }) => ({ base64: strip, mimeType: "image/png" })),
  }),
});
