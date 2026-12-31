import { defineTool } from "../lib/define-tool.ts";
import { z } from "zod";
import { getPack, readModelBytes } from "../../main/store.ts";
import { inspectionGlb } from "../lib/inspection-glb.ts";
import { inspectGlbValidation } from "../lib/glb-validation.ts";
import { selectedRevision } from "../../shared/pack.ts";
import {
  compactBlenderReport,
  measureBlenderChecks,
  renderBlenderPreview,
  verification,
} from "../lib/blender-preview.ts";
import { worldPicture } from "../lib/world-picture.ts";
import { evaluateChecks, knownCheckFacts, type Finding } from "../lib/model-checks.ts";
import type { BlenderGeometryReport } from "../lib/blender-job.ts";

/** The most meshes a plain view's report lists, heaviest first. */
const objectsShown = 15;

/**
 * The geometry report beside a view. The whole report has an entry per mesh: 12–60K
 * characters on models of 64–315 meshes, sent with every view.
 */
export function inspectionReport(view: string, report: BlenderGeometryReport) {
  const compact = compactBlenderReport(report);
  if (view === "review" || view === "contacts" || view === "expressions" || view === "portrait")
    return compact;
  const heaviest = [...report.objects]
    .sort((a, b) => b.triangles - a.triangles)
    .slice(0, objectsShown);
  return {
    ...compact,
    objects: heaviest,
    ...(report.objects.length > objectsShown && {
      objectsOmitted: `${report.objects.length - objectsShown} lighter; blender_query_model prints any mesh's details.`,
    }),
  };
}

export default defineTool({
  inputSchema: z.object({
    packId: z.string().uuid(),
    modelId: z.string().uuid(),
    node: z.string().min(1).max(255).nullish(),
    clip: z.string().min(1).max(255).nullish(),
    seconds: z.number().nonnegative().nullish(),
    view: z
      .enum([
        "perspective",
        "front",
        "side",
        "back",
        "left",
        "top",
        "bottom",
        "low",
        "review",
        "contacts",
        "expressions",
        "portrait",
        "wireframe",
        "world",
      ])
      .default("perspective"),
  }),
  async execute({ packId, modelId, view, node, clip, seconds }, ctx) {
    const model = getPack(packId).models.find((item) => item.id === modelId);
    const revision = model && selectedRevision(model);
    if (!revision) throw new Error("This model needs a selected GLB to inspect.");
    const bytes = readModelBytes(packId, modelId);
    if (seconds != null && !clip) throw new Error("Give the clip to inspect at that time.");
    const focused = node || clip;
    if (focused && ["world", "contacts", "expressions"].includes(view))
      throw new Error("Use a single angle, review, portrait or wireframe with node or clip.");
    if (view === "world") {
      const { world, worldBase64 } = await worldPicture(packId, modelId, bytes, ctx.abortSignal);
      return { modelId, revisionId: revision.id, view, world, base64: worldBase64 };
    }
    const validation = await inspectGlbValidation(bytes);
    const started = performance.now();
    // The close-ups start with what the checks found, the rest follows.
    const findings: Finding[] = [];
    if (view === "contacts")
      evaluateChecks(
        knownCheckFacts(bytes) ?? (await measureBlenderChecks(bytes, ctx.abortSignal)),
        validation,
        model.acceptance,
        undefined,
        undefined,
        bytes,
        findings,
      );
    const result = await renderBlenderPreview({
      model: focused
        ? inspectionGlb(bytes, node ?? undefined, clip ?? undefined, seconds ?? 0)
        : bytes,
      inspectAt: focused ? (seconds ?? 0) : undefined,
      view,
      findings,
      abortSignal: ctx.abortSignal,
    });
    return {
      modelId,
      revisionId: revision.id,
      validation,
      view,
      ...(node && { node }),
      ...(clip && { clip, seconds: seconds ?? 0 }),
      report: inspectionReport(view, result.report),
      ...(result.reviewLayout ? { reviewLayout: result.reviewLayout } : {}),
      ...(result.contactLayout
        ? {
            contactLayout: result.contactLayout,
            // Reviewers read an empty or shorter panel list as a pass.
            contactReview:
              view === "portrait"
                ? "Check the forehead, brow, hairline, eyes, nose, mouth, ears and neck seam across all three views. Compare the atlas if shown."
                : view === "expressions"
                  ? result.contactLayout.panels.length
                    ? "The rest pose and each expression at full weight, from one camera on where they move. Each must read as its name, with the surface bent smoothly: no tears, spikes or smeared paint."
                    : "This model has no expressions, so this is a plain perspective view."
                  : result.contactLayout.panels.length
                    ? `${findings.length ? "The panels with a finding are what the automatic checks named. The other" : "These"} close-ups are places to look, not a list of defects. In your reply, call each panel intended or a defect; a defect blocks ready until repaired. Check the rest of the model in other views too.`
                    : "No crossings, gaps or seams were found to show, so this is a plain perspective view. That is not a pass: check construction in other views.",
          }
        : {}),
      base64: result.previewBase64,
      verification,
      timingMs: { render: Math.round(performance.now() - started) },
    };
  },
  show: ({ base64, ...inspection }) => ({
    data: inspection,
    images: [{ base64, mimeType: "image/png" }],
  }),
});
