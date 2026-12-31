import fs from "node:fs";
import path from "node:path";
import { maxModelBytes } from "../../main/glb-check.ts";
import { addModel, addRevision, getPack } from "../../main/store.ts";
import { convertModelFile } from "../../main/model-convert.ts";
import { selectedRevision, type PackModel } from "../../shared/pack.ts";
import type { PolyHavenUse } from "../../shared/polyhaven.ts";
import type { TriangleBudget } from "../../shared/triangle-budget.ts";
import {
  exportedGlbSummary,
  modelTriangleBudget,
  renderBlenderPreview,
} from "./blender-preview.ts";
import { inspectGlbValidation } from "./glb-validation.ts";
import {
  checksNext,
  evaluateChecks,
  unavailableChecks,
  type Finding,
  type ModelChecks,
} from "./model-checks.ts";
import { downloadPolyHavenModel, type DownloadedModel } from "./polyhaven.ts";
import { temporaryFolder } from "../../main/temporary.ts";

export interface PolyHavenImport {
  packId: string;
  modelId?: string | null | undefined;
  /** Name for a new model; defaults to Poly Haven's name for the asset. */
  name?: string | null | undefined;
  id: string;
  resolution: string;
  preview: boolean;
  signal?: AbortSignal | undefined;
  /** Replaced by tests, which have no Blender. */
  convert?: typeof convertModelFile;
}

/** What a revision keeps of the download: the same record a texture gets. */
export function polyHavenModelUse(model: DownloadedModel): PolyHavenUse {
  return {
    id: model.id,
    name: model.name,
    type: "models",
    url: model.url,
    authors: model.authors,
    license: model.license,
    resolution: model.resolution,
  };
}

/**
 * The saved GLB's size, validation and, with a preview, its automatic checks (scale, pivot,
 * triangle budget, acceptance) and a picture. Without one the checks wait for
 * blender_inspect_model or the review.
 */
export async function inspectImport(options: {
  model: Buffer;
  acceptance?: PackModel["acceptance"];
  triangleBudget?: TriangleBudget | undefined;
  preview: boolean;
  abortSignal?: AbortSignal | undefined;
  render?: typeof renderBlenderPreview;
}): Promise<{
  exported: ReturnType<typeof exportedGlbSummary>;
  validation: Awaited<ReturnType<typeof inspectGlbValidation>>;
  checks: ModelChecks & { next?: string };
  previewBase64?: string;
  previewSource?: "blender";
}> {
  const validation = await inspectGlbValidation(options.model);
  const exported = exportedGlbSummary(options.model);
  const unchecked = (why: string) => ({ exported, validation, checks: unavailableChecks(why) });
  if (!options.preview)
    return unchecked(
      "Not run: the inspection was skipped. Run blender_inspect_model with view review, or set ready, to run them.",
    );
  try {
    const rendered = await (options.render ?? renderBlenderPreview)({
      model: options.model,
      checks: true,
      abortSignal: options.abortSignal,
    });
    const places: Finding[] = [];
    const checks = rendered.checkFacts
      ? evaluateChecks(
          rendered.checkFacts,
          validation,
          options.acceptance,
          options.triangleBudget,
          undefined,
          options.model,
          places,
        )
      : unavailableChecks("No check measurements came back.");
    const next = checksNext(checks, places);
    return {
      exported,
      validation,
      checks: { ...checks, ...(next && { next }) },
      previewBase64: rendered.previewBase64,
      previewSource: "blender",
    };
  } catch (cause) {
    options.abortSignal?.throwIfAborted();
    return unchecked(
      `It could not be inspected: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
  }
}

/**
 * Downloads a Poly Haven model, makes one GLB of its glTF with the
 * .bin and textures beside it, and saves it as the model's new selected
 * revision with the asset's id, name, URL, authors and licence under `polyhaven`.
 */
export async function importPolyHavenModel(input: PolyHavenImport) {
  const pack = getPack(input.packId);
  if (input.modelId && !pack.models.some((item) => item.id === input.modelId))
    throw new Error("Model not found in this pack. Pass null to create a new model.");
  const downloaded = await downloadPolyHavenModel(input.id, input.resolution, input.signal);

  const directory = temporaryFolder("polyhaven");
  let bytes: Buffer;
  let missingTextures: string[];
  try {
    const output = path.join(directory, "model.glb");
    ({ missingTextures } = await (input.convert ?? convertModelFile)(downloaded.path, output));
    bytes = fs.readFileSync(output);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
  // Checked before a new model is added, so a scan too big to save leaves nothing behind.
  if (bytes.length > maxModelBytes)
    throw new Error(
      `${downloaded.name} at ${downloaded.resolution} converts to a ${(bytes.length / 1024 / 1024).toFixed(0)} MB GLB; models must be under 80 MB. Try a lower resolution.`,
    );

  const target = input.modelId ?? addModel(input.packId, input.name?.trim() || downloaded.name).id;
  const note = [
    `Poly Haven ${downloaded.name} · ${downloaded.resolution} · CC0`,
    missingTextures.length ? `missing textures: ${missingTextures.join(", ")}` : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
  const saved = addRevision(input.packId, target, bytes, "import", note, {
    polyhaven: [polyHavenModelUse(downloaded)],
  });
  const model = saved.models.find((item) => item.id === target)!;
  const revision = selectedRevision(model)!;

  const inspection = await inspectImport({
    model: bytes,
    acceptance: model.acceptance,
    triangleBudget: modelTriangleBudget(input.packId, target),
    preview: input.preview,
    abortSignal: input.signal,
  });
  return {
    modelId: target,
    revisionId: revision.id,
    name: model.name,
    status: model.status,
    revisionCount: model.revisions.length,
    cached: downloaded.cached,
    polyhaven: revision.polyhaven,
    ...(missingTextures.length ? { missingTextures } : {}),
    ...inspection,
    verification: input.preview
      ? "Saved GLB read and drawn by Flesh (places given Z-up); target engine not checked. A Poly Haven scan is realistic and high detail: check its triangle count, scale and pivot against the brief."
      : "Saved from Poly Haven's glTF. Not inspected; run blender_inspect_model to check it.",
    source: `Poly Haven (${downloaded.url}), CC0. Name Poly Haven as the source when showing it.`,
  };
}
