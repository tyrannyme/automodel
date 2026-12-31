import type { GeometryReport } from "./geometry-report.ts";
import { getPack, matchingTiles } from "../../main/store.ts";
import { inspectGlbComplexity } from "../../shared/glb-complexity.ts";
import { effectiveTriangleBudget } from "../../shared/triangle-budget.ts";
import { fleshReport, lookWithFlesh } from "./flesh.ts";
import { glbCutouts } from "./glb-cutouts.ts";
import { buildInWorld, type WorldPicture } from "./world-picture.ts";
import { inspectGlbValidation } from "./glb-validation.ts";
import {
  checksNext,
  evaluateChecks,
  rememberCheckFacts,
  unavailableChecks,
  type CheckFacts,
  type Finding,
  type ModelChecks,
} from "./model-checks.ts";

export type ModelView =
  | "perspective"
  | "front"
  | "side"
  | "back"
  | "left"
  | "top"
  | "bottom"
  | "low"
  | "review"
  | "contacts"
  | "portrait"
  | "expressions"
  | "wireframe";

export type ContactLayout = {
  coordinateOrigin: "top-left";
  imageSize: { width: number; height: number };
  panels: Array<
    {
      x: number;
      y: number;
      width: number;
      height: number;
      parts: string[];
    } & (
      | { kind: "atlas" }
      | {
          location: [number, number, number];
          camera: [number, number, number];
          kind:
            | "opening"
            | "crossing"
            | "gap"
            | "overlap"
            | "seam"
            | "junction"
            | "expression"
            | "portrait"
            | Finding["kind"];
          /** What an automatic check says of this place. */
          finding?: string;
          /** Widest measured gap in meters, for gap panels. */
          gap?: number;
        }
    )
  >;
};

export const reviewLayout = {
  coordinateOrigin: "top-left",
  imageSize: { width: 1536, height: 1024 },
  panels: [
    { view: "perspective", x: 0, y: 0, width: 512, height: 512 },
    { view: "front", x: 512, y: 0, width: 512, height: 512 },
    { view: "side", x: 1024, y: 0, width: 512, height: 512 },
    { view: "back", x: 0, y: 512, width: 512, height: 512 },
    {
      view: "low",
      x: 512,
      y: 512,
      width: 512,
      height: 512,
      purpose: "Front three-quarter from below: under hems, inside cuffs and under the chin.",
    },
  ],
  thumbnail: {
    sourceView: "perspective",
    x: 1216,
    y: 704,
    width: 128,
    height: 128,
    purpose: "Check whether the silhouette remains readable at a smaller display size.",
  },
  groundPlane: "none; compare bounds.min[2] with Z=0 for ground clearance",
} as const;
export const verification =
  "Saved GLB read and drawn by Flesh (places given Z-up); target engine not checked. Read the image before deciding whether the revision is ready.";

interface PreviewOptions {
  model: Buffer;
  view?: ModelView;
  inspectAt?: number | undefined;
  /** Also measure the automatic checks' facts in the same job. */
  checks?: boolean;
  /** Places the checks named, which the contacts view shows first. */
  findings?: Finding[] | undefined;
  abortSignal?: AbortSignal | undefined;
}

export async function renderPreview(options: PreviewOptions) {
  const { model, view = "perspective", findings } = options;
  const looked = await lookWithFlesh(
    {
      model,
      view,
      checks: options.checks ?? false,
      seconds: options.inspectAt,
      ...(view === "contacts" && { findings }),
    },
    options.abortSignal,
  );
  const facts = looked.facts && cutoutsIn(looked.facts, model);
  if (facts) rememberCheckFacts(model, facts);
  return {
    report: fleshReport(model, looked, options.inspectAt !== undefined),
    previewBase64: Buffer.from(looked.preview!).toString("base64"),
    ...(view === "review" && { reviewLayout }),
    ...(facts && { checkFacts: facts }),
    ...(looked.layout && { contactLayout: looked.layout as ContactLayout }),
  };
}

/** The automatic checks' facts alone: no render, well under a second for most models. */
export async function measureChecks(model: Buffer, abortSignal?: AbortSignal): Promise<CheckFacts> {
  const { facts: measured } = await lookWithFlesh({ model, checks: true }, abortSignal);
  const facts = cutoutsIn(measured!, model);
  rememberCheckFacts(model, facts);
  return facts;
}

function cutoutsIn(facts: CheckFacts, model: Buffer): CheckFacts {
  // Flesh has already read the pixels, including interlaced PNGs and data URIs.
  if (facts.cutouts?.length) return facts;
  const cutouts = glbCutouts(model);
  return cutouts.length ? { ...facts, cutouts } : facts;
}

/** The acceptance criteria the builder declared for a model, if any. */
export function modelAcceptance(packId?: string, modelId?: string) {
  if (!packId || !modelId) return undefined;
  try {
    return getPack(packId).models.find((model) => model.id === modelId)?.acceptance;
  } catch {
    return undefined;
  }
}

function modelName(packId?: string, modelId?: string) {
  if (!packId || !modelId) return undefined;
  try {
    return getPack(packId).models.find((model) => model.id === modelId)?.name;
  } catch {
    return undefined;
  }
}

/** The triangle limit a saved model is held to: its own, else the pack's, else the default. */
export function modelTriangleBudget(packId?: string, modelId?: string) {
  if (!packId || !modelId) return undefined;
  try {
    const pack = getPack(packId);
    return effectiveTriangleBudget(
      pack,
      pack.models.find((model) => model.id === modelId),
    );
  } catch {
    return undefined;
  }
}

export function compactReport(report: GeometryReport) {
  return {
    coordinateSystem: report.coordinateSystem,
    meshCount: report.meshCount,
    vertices: report.vertices,
    triangles: report.triangles,
    bounds: report.bounds,
    materialCount: report.materials.length,
    imageCount: new Set(report.materials.flatMap((material) => material.images)).size,
    meshesWithoutUV: report.objects.filter((object) => !object.uvLayers.length).length,
    warnings: report.warnings.slice(0, 8),
    warningCount: report.warnings.length,
    ...(report.clips?.length ? { clips: report.clips } : {}),
    ...(report.rigClips?.length ? { rigClips: report.rigClips } : {}),
    ...(report.clips?.length || report.rigClips?.length
      ? {
          clipsNext:
            "Play the clips in CatKit's viewport with play_model_clips and review the frames.",
        }
      : {}),
    ...(report.expressions?.length
      ? {
          expressions: report.expressions,
          expressionsNext:
            'Look at each expression beside the rest pose with inspect_model view: "expressions".',
        }
      : {}),
    ...(report.notes?.length ? { notes: report.notes } : {}),
    ...(report.ideas?.length ? { ideas: report.ideas } : {}),
    ...(report.printed ? { printed: report.printed } : {}),
  };
}

export function exportedGlbSummary(model: Buffer) {
  try {
    const { parts, warnings, ...summary } = inspectGlbComplexity(model);
    return {
      ...summary,
      coordinateSystem: "glTF Y-up; dimensions are X/Y/Z meters",
      totalParts: parts.length,
      warnings: warnings.slice(0, 8),
      warningCount: warnings.length,
    };
  } catch (cause) {
    return { error: cause instanceof Error ? cause.message : String(cause) };
  }
}

/** Called after persistence: preview failure must not hide or duplicate the saved revision. */
export async function previewSavedRevision({
  world,
  ...options
}: SavedRevision & {
  /** Also draw it in the pack's world, if the pack has one. */
  world?: boolean;
}): Promise<
  Awaited<ReturnType<typeof previewRevision>> & Partial<WorldPicture> & { worldError?: string }
> {
  const { packId, modelId, model, abortSignal } = options;
  // Side by side: Flesh and the playground's renderer don't wait for each other.
  const [preview, inWorld] = await Promise.all([
    previewRevision(options),
    world && packId && modelId ? buildInWorld(packId, modelId, model, abortSignal) : undefined,
  ]);
  if (!inWorld) return preview;
  return {
    ...preview,
    ...inWorld.picture,
    timingMs: { ...preview.timingMs, world: inWorld.ms },
  };
}

interface SavedRevision {
  model: Buffer;
  report: GeometryReport;
  enabled: boolean;
  /** The saved model, so its declared acceptance criteria run with the automatic checks. */
  packId?: string;
  modelId?: string;
  abortSignal?: AbortSignal | undefined;
}

async function previewRevision(options: SavedRevision): Promise<{
  geometry: ReturnType<typeof compactReport>;
  validation: Awaited<ReturnType<typeof inspectGlbValidation>>;
  exported: ReturnType<typeof exportedGlbSummary>;
  checks: ModelChecks & { next?: string };
  previewBase64?: string;
  previewError?: string;
  verification: string;
  timingMs?: { render?: number; checks?: number; world?: number };
}> {
  const geometry = compactReport(options.report);
  const validation = await inspectGlbValidation(options.model);
  const exported = exportedGlbSummary(options.model);
  const acceptance = modelAcceptance(options.packId, options.modelId);
  const triangleBudget = modelTriangleBudget(options.packId, options.modelId);
  const name = modelName(options.packId, options.modelId);
  const checked = (facts: CheckFacts) => {
    const places: Finding[] = [];
    const checks = evaluateChecks(
      facts,
      validation,
      acceptance,
      triangleBudget,
      name,
      options.model,
      places,
      acceptance?.edges && options.packId && options.modelId
        ? matchingTiles(getPack(options.packId), options.modelId)
        : undefined,
    );
    const next = checksNext(checks, places);
    return { ...checks, ...(next && { next }) };
  };
  if (!options.enabled) {
    const started = performance.now();
    // Checks need no render, so they still run when the preview is skipped.
    const checks = await measureChecks(options.model, options.abortSignal).then(
      checked,
      (cause: unknown) => unavailableChecks(cause instanceof Error ? cause.message : String(cause)),
    );
    return {
      geometry,
      validation,
      exported,
      checks,
      verification: "Preview skipped; revision is not visually verified.",
      timingMs: { checks: Math.round(performance.now() - started) },
    };
  }
  const started = performance.now();
  try {
    const preview = await renderPreview({ ...options, checks: true });
    return {
      // What the script printed, and what Flesh said of it, belong to the build, not to the preview job.
      geometry: compactReport({
        ...preview.report,
        ...(options.report.notes && { notes: options.report.notes }),
        ...(options.report.ideas && { ideas: options.report.ideas }),
        printed: options.report.printed ?? "",
      }),
      validation,
      exported,
      checks: preview.checkFacts
        ? checked(preview.checkFacts)
        : unavailableChecks("Flesh returned no measurements."),
      previewBase64: preview.previewBase64,
      verification,
      timingMs: { render: Math.round(performance.now() - started) },
    };
  } catch (error) {
    return {
      geometry,
      validation,
      exported,
      checks: unavailableChecks("The preview job failed."),
      previewError: (error instanceof Error ? error.message : String(error)).replace(
        " No revision was saved.",
        "",
      ),
      verification:
        "Revision saved, but preview failed. Keep it in-progress and inspect this revision before retrying creation or marking ready.",
    };
  }
}

export function revisionOutput<T extends { previewBase64?: string; worldBase64?: string }>(
  result: T,
) {
  const { previewBase64, worldBase64, ...metadata } = result;
  return {
    data: {
      ...metadata,
      ...(worldBase64
        ? {
            worldPicture: `The ${previewBase64 ? "second" : "first"} image is the pack's world with this model in it, at the size and through the camera the game shows. Judge there whether it reads, and its defects in the preview.`,
          }
        : {}),
    },
    images: [previewBase64, worldBase64].flatMap((base64) =>
      base64 ? [{ base64, mimeType: "image/png" }] : [],
    ),
  };
}
