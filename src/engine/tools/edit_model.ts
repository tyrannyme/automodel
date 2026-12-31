import { defineTool } from "../lib/define-tool.ts";
import { z } from "zod";
import { getPack, updateModel, updateModelReviews } from "../../main/store.ts";
import { acceptanceSchema, cleanAcceptance } from "../../shared/model-review.ts";
import { CatkitError, notFound } from "../../shared/errors.ts";
import { TRIANGLE_BUDGET_RANGE } from "../../shared/triangle-budget.ts";
import { modelDetails } from "../lib/model-details.ts";

export default defineTool({
  inputSchema: z.object({
    packId: z.string().uuid(),
    modelId: z.string().uuid(),
    name: z.string().optional(),
    brief: z.string().optional(),
    folder: z
      .string()
      .optional()
      .describe(
        "Logical folder for browsing and release exports, e.g. Props/Market. Empty moves to root. To change several models' folders, tags or other shared fields, use edit_models.",
      ),
    role: z
      .enum(["deliverable", "scene-support"])
      .optional()
      .describe("Scene support is included in project backups but excluded from default releases."),
    collision: z
      .enum(["auto", "box", "convex", "trimesh", "none"])
      .nullish()
      .describe(
        "What the model's release GLB collides as in Godot, when the shapes CatKit picks are wrong: a decal needs none, a pile the player only walks around can be a box. auto goes back to the shapes that fit; null or omitted keeps the current one. A moving jointed part gets its own shape that follows it, and a skinned piece one capsule on its root; box and convex apply to these too, but a trimesh can only be static, so moving parts get hulls.",
      ),
    provenance: z
      .object({
        author: z.string().optional(),
        license: z.string().optional(),
        sourceUrl: z.string().optional(),
      })
      .optional()
      .describe(
        "Replaces the model's whole provenance. Credit the user's own work from userProfile in pack_context.",
      ),
    tags: z.array(z.string()).optional(),
    triangleBudget: z
      .number()
      .int()
      .min(0)
      .max(TRIANGLE_BUDGET_RANGE[1])
      .nullish()
      .describe(
        "This model's triangle limit, for a brief that states one. 0 goes back to the pack's budget; null or omitted keeps the current one.",
      ),
    acceptance: acceptanceSchema
      .nullable()
      .optional()
      .describe(
        "Replaces the model's machine-checked acceptance criteria; {} clears them, null keeps them. They run with the automatic checks on every build and gate ready.",
      ),
    status: z.enum(["planned", "in-progress", "ready"]).optional(),
    selectedRevisionId: z
      .string()
      .uuid()
      .nullable()
      .optional()
      .describe("Revision to select. Null or omitted keeps the current selection."),
  }),
  execute({ packId, modelId, acceptance, collision, ...patch }) {
    // Callers may send null for unused fields; null must not deselect.
    const defined = Object.fromEntries(
      Object.entries(patch).filter(
        ([key, value]) =>
          value !== undefined &&
          !((key === "selectedRevisionId" || key === "triangleBudget") && value === null),
      ),
    ) as Parameters<typeof updateModel>[2];
    if (collision) defined.collision = collision === "auto" ? null : collision;
    if (defined.status === "ready")
      throw new CatkitError(
        "bad_input",
        "A model becomes ready through a review.",
        "Call review { models }, with mode: blockout for a blockout.",
      );
    const { selectedRevisionId } = defined;
    if (
      selectedRevisionId &&
      !getPack(packId)
        .models.find((model) => model.id === modelId)
        ?.revisions.some(({ id }) => id === selectedRevisionId)
    )
      throw notFound(`This model has no version ${selectedRevisionId}.`);
    const criteria = acceptance && cleanAcceptance(acceptance);
    updateModel(packId, modelId, defined);
    // Saved once the edit has succeeded: an unknown revision fails it.
    if (criteria) updateModelReviews(packId, modelId, { acceptance: criteria });
    const pack = getPack(packId);
    return modelDetails(
      pack,
      pack.models.find((model) => model.id === modelId)!,
    );
  },
});
