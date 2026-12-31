import { createHash } from "node:crypto";
import {
  commitReviews,
  type Superseded,
  getPack,
  matchingTiles,
  readAssetBytes,
  readModelBytes,
  saveReviewImage,
} from "../../main/store.ts";
import { CatkitError } from "../../shared/errors.ts";
import { currentInvocation } from "../context.ts";
import { glbClips, glbExpressions } from "../../shared/glb-clips.ts";
import { inspectGlbComplexity } from "../../shared/glb-complexity.ts";
import { glbOffset } from "../../shared/glb-offset.ts";
import { effectiveTriangleBudget } from "../../shared/triangle-budget.ts";
import { characterTag, needsPortrait, faceRules, readFace } from "./face-review.ts";
import type { FaceReview, ModelReviewRecord } from "../../shared/model-review.ts";
import {
  selectedRevision,
  type ModelRevision,
  type Pack,
  type PackModel,
} from "../../shared/pack.ts";
import { measureBlenderChecks, renderBlenderPreview } from "./blender-preview.ts";
import { inspectGlbValidation } from "./glb-validation.ts";
import {
  evaluateChecks,
  knownCheckFacts,
  unavailableChecks,
  type ModelChecks,
} from "./model-checks.ts";
import { playModelClips } from "./playground.ts";
import { requestMentions, reviewPackReferences } from "./review-request.ts";

export type ReviewMode = "ready" | "blockout";
/** An image the reviewer sees, saved in the pack. */
export type ReviewImage = {
  path: string;
  label: string;
  /** The candidate a render shows; references have none. */
  modelId?: string;
};
type Verdict =
  | { verdict: "ready" | "revise"; revisionId: string }
  | { verdict: "unavailable"; reason: string; revisionId?: string };
/** One model's outcome in a review. */
export type ModelReview = Verdict & {
  modelId: string;
  name: string;
  status?: "ready" | "in-progress";
  superseded?: true;
  supersededBy?: Superseded;
  /** The verdict was saved on the reviewed revision without changing the selected one. */
  earlierRevision?: true;
  next?: string;
  /** Empty when there are none, including when the review was unavailable. */
  defects: string[];
  face?: FaceReview;
  /** Who judged it, or the automatic checks; absent when nobody did. */
  reviewer?: string;
  /**
   * The last review in this mode judged this revision with the same brief and
   * acceptance, so its verdict stands.
   */
  carriedOver?: true;
  /**
   * Meters, on Blender's Z-up axes, the selected revision moved the approved one, such as a corrected pivot;
   * nothing else changed, so its approval was carried over.
   */
  moved?: [number, number, number];
  /** Reviews are off: only the automatic checks ran, in ready mode. */
  skipped?: true;
  /**
   * Its clips were not played: CatKit's viewport could not, so nothing was judged, or the review
   * was of stills. Unplayed clips keep a model from becoming ready.
   */
  unplayed?: true;
  /**
   * CatKit's automatic checks could not run, so nothing was judged and the model stays in
   * progress.
   */
  unchecked?: true;
  /** A portrait was required and could not be made. */
  incompleteFace?: true;
  /** A reviewer outside CatKit has the renders; its verdict comes with this review's ID. */
  awaiting?: string;
  /** Ready reviews: CatKit's automatic checks, which run first and gate the reviewer. */
  checks?: ModelChecks;
};
type Settled = Verdict &
  Pick<
    ModelReview,
    | "defects"
    | "face"
    | "incompleteFace"
    | "reviewer"
    | "carriedOver"
    | "moved"
    | "skipped"
    | "unplayed"
    | "unchecked"
    | "awaiting"
    | "checks"
  >;
type Timing = { checks?: number; reviewRender?: number; playback?: number };
/** A review of one or more models, in the order they were asked for. */
export type ReviewBatch = {
  mode: ReviewMode;
  reviews: ModelReview[];
  images: ReviewImage[];
  timingMs: Timing;
};

/** The reviewer label when the automatic checks fail and nobody judges. */
export const checksReviewer = "CatKit checks";
/** The reviewer label when reviews are off. */
export const skippedReviewer = "Review skipped";

const next = {
  awaiting:
    "Judge the renders against the brief with the rubric, or better, have a fresh subagent that didn't build it do that, then call submit_review.",
  checks:
    'The automatic checks failed, so no renders were reviewed. Repair these in a new revision, then review again. If a part is meant to float or stand apart, name it in acceptance separateParts. blender_inspect_model { view: "contacts" } shows the places they name up close.',
  revise:
    "Repair these defects in a new revision, then review again. If one is intended by the brief, tell the person why.",
  carriedOver:
    "Carried over: the revision, brief and acceptance are unchanged since this verdict, so asking again does not review again. Repair the defects in a new revision first.",
  unplayed:
    "Its clips have not been played in CatKit's viewport, so the model stays in progress: clips must be played before it can be ready. Tell the person why, and review again once they can.",
  stills:
    "The stills passed. Its clips have not been played, so nothing was recorded and its status was left alone. Review it without stills to make it ready.",
  unchecked:
    "CatKit's automatic checks could not run, so the model stays in progress: they must pass before it can be ready. Tell the person the reason, and review again once Blender can run them.",
  superseded: {
    revision:
      "This verdict doesn't count: another revision was selected after the review began. The status was left alone. Review the model again.",
    inputs:
      "This verdict doesn't count: the model's brief, acceptance or references, or the pack's style, changed after the review began. The status was left alone. Review the model again.",
  },
  unavailable:
    "The review could not run, so the model stays in progress. Tell the person the reason, and review again once that is solved.",
  blockout:
    "Rework the blockout or its construction plan for these points, then continue to detailing. Review the blockout again only if a fix rebuilt a major part.",
};

/** What the builder should do after one model's outcome; nothing once it is approved. */
export function nextStep(
  review: Pick<
    ModelReview,
    | "verdict"
    | "reviewer"
    | "carriedOver"
    | "unplayed"
    | "unchecked"
    | "incompleteFace"
    | "awaiting"
  >,
  mode: ReviewMode,
  /** An unavailable review left the model in progress. */
  kept: boolean,
  superseded?: Superseded,
): string | undefined {
  if (superseded) return next.superseded[superseded];
  if (review.verdict === "revise")
    return review.carriedOver
      ? next.carriedOver
      : mode === "blockout"
        ? next.blockout
        : review.reviewer === checksReviewer
          ? next.checks
          : next.revise;
  if (review.awaiting) return next.awaiting;
  if (review.unplayed) return review.verdict === "ready" ? next.stills : next.unplayed;
  if (review.incompleteFace)
    return "The face review is incomplete. Check the portrait framing and review again before marking ready.";
  if (review.unchecked) return next.unchecked;
  return kept ? next.unavailable : undefined;
}

function settleReview(
  review: ModelReview,
  mode: ReviewMode,
  superseded?: Superseded | "recorded",
): Pick<ModelReview, "earlierRevision" | "status" | "superseded" | "supersededBy" | "next"> {
  if (superseded === "recorded") return { earlierRevision: true as const };
  const kept = mode === "ready" && review.verdict === "unavailable";
  const stills = review.verdict === "ready" && review.unplayed;
  const status: ModelReview["status"] =
    mode === "blockout" || !review.revisionId || review.awaiting || stills
      ? undefined
      : review.verdict === "revise" || kept
        ? "in-progress"
        : "ready";
  const step = nextStep(review, mode, kept, superseded);
  return {
    ...(status && !superseded ? { status } : {}),
    ...(superseded ? { superseded: true as const, supersededBy: superseded } : {}),
    ...(step ? { next: step } : {}),
  };
}

const rubrics: Record<ReviewMode, string> = {
  ready: `You see its brief, the pack style and renders of the exported GLB: a sheet with perspective, front, side, back and low three-quarter views, and close-ups chosen by geometry, listed in closeUps: openings (looking into a rim such as a cuff, hem or collar with another part inside), crossings, joints, gaps, coincident faces and color seams. Reference images, when there are any, come with the renders, each with its name.

An opening close-up shows whether the part inside meets the rim around it. A hand floating inside an empty sleeve, background or seams showing between hips and thighs under a hem, or a neck and collar that do not meet are defects.

A defect is a concrete problem visible in these images that a player or artist would notice: a requested feature missing or unreadable, parts floating, poking through, or leaving gaps or holes (including openings seen from below, such as a sleeve or hem showing empty space around a limb, or a neck and collar that do not meet), coincident faces (black or speckled patches), banding, broken ground contact, or a violated explicit limit. Name each defect with where it is, in a sentence or two. Leave out taste changes, extra detail or features the brief didn't request. When the brief sets a visual quality bar, such as smooth, polished or the look of a named game, what visibly falls short of it is a defect: facets or stepped silhouettes on curved forms, hard unrounded edges, and surfaces missing the detail their materials call for, such as wood grain, fabric weave or metal sheen. Judge voxel art as such: one voxel size throughout, a silhouette that reads at that scale, deliberate colour placement and no stray single voxels; hard cube edges are the style, so never ask for smoothing or bevels. Judge PlayStation 1 art as such: small textures with crisp, visible texels, detail and shading painted into them, coarse faceted geometry and few colours are the style; blurry or filtered textures, texel sizes that differ across adjoining surfaces and modern sheen are defects. Mark it "revise" when you find any defect and "ready" when there are none.

The builder repairs everything you list in one revision, and each defect you miss costs another build and review. Look at every view of the sheet and every close-up, and list every defect you find as its own entry, including small ones, not only the most obvious.

When the brief asks to match a reference, compare the rendered model with that reference, including silhouette, proportions and facial expression. Flag clear mismatches rather than accepting a checklist of present parts. Allow simplification required by the stated geometry budget; do not require every painted detail to become geometry. Pack references can guide style without defining the target model's shape.

When the brief or pack style asks the model to match the pack's style or named models, style fit is a requirement of the brief, not taste. Look at one or two of those models as well, by inspecting them, compare this one with them, and report each clear deviation as a defect, phrased as a mismatch with this pack rather than poor quality: a different look can be well made and still be off-style for this pack. For example: colours clearly more saturated, brighter or darker than the style models' palette, or hues the set does not use; geometry visibly denser than theirs, such as many small facets or parts where they use a few chunky ones; bevel, facet or shading language that differs, such as smooth round forms against their flat chunky facets; proportions or scale off from theirs. Each material should read as what it is: a part painted in another material's colour, such as a roof in the stone's grey, reads as unfinished.

Parts must be structurally plausible. A roof sits on and is carried by its supports, beams meet the parts they join instead of clipping through them or stopping short, and nothing is rotated off its support, such as a roof turned at an angle to the posts that carry it. Report each such problem with where it is.

When the model has animation clips, an image shows them played in CatKit's viewport: two rows per clip, the first from the front three-quarter and the second from the side, frames left to right at the labelled times. Check every frame: parts must stay joined at their joints through the motion, never detaching, floating apart or passing through each other; a mesh bent by a skeleton must bend smoothly at its joints, without collapsing, pinching, tearing or pieces left behind; each clip must read as its name (a walk cycles the limbs or body, a hit recoils, a die collapses or falls and ends at rest on the ground); a looping clip's motion must flow back into its first frame. Report a clip defect with the clip, the time and the part.

The renders use neutral lighting and a Standard view transform, so lit faces show their base colour at about 90% brightness and shadowed faces darker. Judge colour from the lit faces; a slightly darker shade of the requested colour is not a wrong colour.`,

  blockout: `You see its brief, which should include a construction plan (which features are modeled and which are painted, a triangle allocation per part, and materials), the pack style, a sheet with perspective, front, side, back and low three-quarter views of the exported blockout, and reference images when available.

Judge only decisions that are expensive to change after detailing: silhouette, proportions and the size and placement of major masses compared with the reference; whether each identifying feature's planned construction, modeled geometry or painted texture, can reach the look of the reference within the stated budget; and whether the triangle allocation leaves room for the parts still to come. For example, flag a face planned as separate polygon pieces when the reference shows a soft painted face, a head too small for the reference's proportions, or a plan that spends most of the budget on one accessory. If the brief has no construction plan, report that as a defect.

Missing surface detail, textures, colors, bevels, small gaps and other finishing work come later, and shape refinements such as lock waves, curl tightness or small proportion changes can be made while detailing. List every problem that would force rebuilding a major part after detailing, in one pass, each as its own entry. Mark it "ready" when detailing can start.`,
};

/** What to look for in this mode, for a reviewer who may have built the model. */
export const reviewRubric = (mode: ReviewMode, portraits: boolean) =>
  [
    `Judge whether ${mode === "ready" ? "this model is ready" : "this rough blockout is ready for detailing"}, as strictly if you built it yourself. ${rubrics[mode]}`,
    ...(portraits ? [faceRules] : []),
  ].join("\n\n");

/** One model the reviewer judges: its brief, last findings and measurements. */
export type ReviewCandidate = {
  id: string;
  name: string;
  brief: string;
  /** The last review's findings in this mode: a checklist, not a verdict. */
  findings: string[];
  measurements: { triangles: number; materials: number; size: number[] };
  /** What each close-up shows, in reading order. */
  contacts?: Array<{ kind: string; parts: string[] }>;
  /** The name of the candidate whose geometry, and close-ups, this one shares. */
  twinOf?: string;
};

/** Replaceable in tests; the defaults measure and render with Blender and play clips in CatKit. */
export const readyReviewer = {
  measure: measureBlenderChecks,
  render: renderBlenderPreview,
  play: playModelClips,
};
type Render = Awaited<ReturnType<typeof renderBlenderPreview>>;
type Playback = Awaited<ReturnType<typeof playModelClips>>;

const lengthLimit = (text: string, limit: number) =>
  text.length > limit ? `${text.slice(0, limit)}…` : text;

/**
 * The defects in one model's verdict, with the last findings it says are still present.
 * Undefined when it can't be read: that must never come out as approval.
 */
function readDefects(
  entry: Record<string, unknown>,
  findings: string[],
  face?: FaceReview,
): string[] | undefined {
  if (entry.verdict !== "ready" && entry.verdict !== "revise") return undefined;
  if (
    (entry.defects !== undefined || entry.verdict === "revise") &&
    !(
      Array.isArray(entry.defects) &&
      entry.defects.every((item: unknown) => typeof item === "string")
    )
  )
    return undefined;
  const defects = ((entry.defects as string[] | undefined) ?? []).slice(0, 12);
  const answers = Array.isArray(entry.previous) ? entry.previous : [];
  const present = findings.filter((_, index) =>
    answers.some((item) => Number(item?.finding) === index + 1 && item.status === "present"),
  );
  // Keep the feature label when the same fault also appears in the general list.
  const faceDefects = new Map<string, string>();
  for (const [feature, value] of Object.entries(face ?? {})) {
    if (value.startsWith("defect:")) {
      const fault = value.slice("defect:".length).trim();
      faceDefects.set(fault, `${feature}: ${fault}`);
    }
  }
  return [
    ...new Set([
      ...faceDefects.values(),
      ...defects.filter((defect) => !faceDefects.has(defect.trim())),
      ...present,
    ]),
  ];
}

/** A candidate in the reviewer's hands, with what its verdict is held against. */
export type OpenCandidate = {
  modelId: string;
  revisionId: string;
  key: string;
  /** Its own inputs as they were rendered: a verdict on anything older is refused. */
  ownKey: string;
  briefKey: string;
  referenceIds: string[];
  /** The last review's findings, which the verdict answers by number. */
  findings: string[];
  /** Defects measured in its clips, which stand whatever the reviewer says. */
  measured: string[];
  /** It has a portrait, so the verdict must cover the eight face features. */
  portrait: boolean;
  /** Its clips were left unplayed, so approval of its stills can't make it ready. */
  unplayed?: true;
};
export type OpenReview = {
  packId: string;
  mode: ReviewMode;
  scope?: string;
  candidates: OpenCandidate[];
};

/**
 * A reviewer can report defects after a rebuild. Approval still requires the reviewed
 * revision and its inputs to be current.
 */
export function recordVerdicts(
  review: OpenReview,
  verdicts: Map<string, Record<string, unknown>>,
  reviewer: string,
): ModelReview[] {
  const { packId, mode } = review;
  const pack = getPack(packId);
  const judged = review.candidates.flatMap((candidate) => {
    const entry = verdicts.get(candidate.modelId);
    if (!entry) return [];
    const name = pack.models.find((item) => item.id === candidate.modelId)?.name ?? "Model";
    const face = candidate.portrait ? readFace(entry.face) : undefined;
    if (candidate.portrait && !face)
      throw new CatkitError("bad_input", `${name} has a portrait. ${faceRules}`);
    const found = readDefects(entry, candidate.findings, face);
    if (!found) throw new CatkitError("bad_input", `${name} needs a verdict with its defects.`);
    const defects = [...new Set([...candidate.measured, ...found])];
    const revise = entry.verdict === "revise";
    const outcome = revise || defects.length ? "revise" : "ready";
    return [{ candidate, name, face, defects, revise, outcome } as const];
  });
  const assetHashes = new Map<string, string>();
  const superseded = commitReviews(
    packId,
    judged.map(({ candidate, face, defects, revise, outcome }) => ({
      modelId: candidate.modelId,
      revisionId: candidate.revisionId,
      keepEarlierDefects: revise,
      // Approved stills leave no record: the next review would take it for an approval.
      ...((outcome === "revise" || !candidate.unplayed) && {
        ...(mode === "ready" && { status: outcome === "ready" ? "ready" : "in-progress" }),
        record: {
          mode,
          revisionId: candidate.revisionId,
          verdict: outcome,
          defects: defects.map((defect) => lengthLimit(defect, 600)),
          ...(face ? { face } : {}),
          reviewer,
          at: new Date().toISOString(),
          referenceIds: candidate.referenceIds,
          key: candidate.key,
          briefKey: candidate.briefKey,
        },
      }),
      isCurrent: (pack, current) =>
        candidate.ownKey ===
        ownKey(
          current,
          {
            pack,
            ...(review.scope !== undefined ? { scope: review.scope } : {}),
            assetHashes,
          },
          candidate.referenceIds,
        ),
    })),
  );
  return judged.map(({ candidate, name, face, defects, outcome }) => {
    const settled: ModelReview = {
      modelId: candidate.modelId,
      name,
      verdict: outcome,
      revisionId: candidate.revisionId,
      defects,
      reviewer,
      ...(face ? { face } : {}),
      ...(candidate.unplayed && outcome === "ready" ? { unplayed: true as const } : {}),
    };
    return {
      ...settled,
      ...settleReview(settled, mode, superseded.get(candidate.modelId)),
    };
  });
}

/**
 * What starts the inputs a verdict is held to, and what ends them. Saved verdicts carry their
 * hash, so another value here has every model in every pack reviewed anew.
 */
const policy = [5, ["gpt-6.3-astra", "high"]];
const noRequest = null;

export type ReviewContext = {
  pack: Pack;
  scope?: string;
  /** Invocation-local only: replacing a reference between reviews must invalidate it. */
  assetHashes?: Map<string, string>;
};

/** The references that go with a review: one more for each model past the first, up to eight. */
const mostReferences = (models: number) => 4 + Math.min(models - 1, 4);

/** "Chess Set – Neon" belongs to the "chess set" family. */
function family(name: string): string | undefined {
  const stem = name
    .split(/\s[–—-]\s|:\s|\s\(/)[0]!
    .trim()
    .toLowerCase();
  return stem.length >= 3 && stem !== name.trim().toLowerCase() ? stem : undefined;
}

function reviewInputs(
  model: PackModel,
  context: ReviewContext,
  referenceIds = model.reviews?.at(-1)?.referenceIds,
  /**
   * Count the approved models of its family, which set the standard it is held to,
   * and the status and revision of every model it is compared with. An open review
   * leaves both out: other agents build and approve those models meanwhile.
   */
  siblings = true,
): unknown[] {
  const { pack } = context;
  const references = (items: PackModel["references"]) =>
    items.map((reference) => {
      let content = context.assetHashes?.get(reference.path);
      if (content === undefined) {
        try {
          content = createHash("sha256")
            .update(readAssetBytes(pack.id, reference.path))
            .digest("hex");
        } catch {
          // The reviewer skips unreadable references. Restoring one changes the key.
          content = "unavailable";
        }
        context.assetHashes?.set(reference.path, content);
      }
      return [reference.id, reference.name, reference.note, reference.path, content];
    });
  const mentions = requestMentions(`${pack.styleNotes}\n${model.brief}`, pack, model.id);
  const stem = family(model.name);
  const modules = Object.entries(selectedRevision(model)?.modules ?? {}).sort();
  // Include models used as explicit or family style anchors, not unrelated pack
  // bookkeeping. Marking this candidate ready must not invalidate its own review.
  const anchors = pack.models.filter(
    (other) =>
      other.id !== model.id &&
      (mentions.some((mention) => mention.kind === "model" && mention.id === other.id) ||
        (siblings &&
          other.status === "ready" &&
          ((stem && family(other.name) === stem) ||
            modules.some(([name]) => name in (selectedRevision(other)?.modules ?? {}))))),
  );
  const shown = new Set(referenceIds);
  const modelReferences = pack.models.flatMap((other) =>
    other.references.filter(
      (reference) =>
        shown.has(reference.id) ||
        mentions.some((mention) => mention.kind === "reference" && mention.id === reference.id),
    ),
  );
  return [
    ...policy,
    context.scope?.trim() ?? "",
    model.name,
    model.brief,
    model.acceptance ?? {},
    characterTag(model),
    // Only when set, so verdicts from before budgets still carry over.
    ...(model.triangleBudget || pack.triangleBudget
      ? [[model.triangleBudget ?? null, pack.triangleBudget ?? null]]
      : []),
    modules,
    pack.styleNotes,
    references(model.references),
    // Check what this model would receive alone (including newly added images)
    // and what the reviewer actually saw, even if the next review has other models.
    references(
      reviewPackReferences(pack, mentions).slice(
        0,
        Math.max(0, mostReferences(1) - model.references.length),
      ),
    ),
    references(pack.references.filter((reference) => shown.has(reference.id))),
    references(modelReferences),
    anchors.map((other) => [
      other.id,
      other.name,
      other.brief,
      ...(siblings
        ? [
            other.status,
            other.selectedRevisionId,
            Object.entries(selectedRevision(other)?.modules ?? {}).sort(),
          ]
        : []),
      references(other.references),
    ]),
  ];
}

const hashInputs = (inputs: unknown[]) =>
  createHash("sha256").update(JSON.stringify(inputs)).digest("hex");

/** Fingerprint mutable review inputs, not just reference IDs. */
export function reviewKey(
  model: PackModel,
  context: ReviewContext,
  referenceIds?: string[],
): string {
  return hashInputs([...reviewInputs(model, context, referenceIds), noRequest]);
}

/**
 * What an open review is held to when its verdict arrives. Models that share a module are
 * often reviewed at once, so approving one must not cancel the reviews of the others.
 */
function ownKey(model: PackModel, context: ReviewContext, referenceIds: string[]): string {
  return hashInputs([...reviewInputs(model, context, referenceIds, false), noRequest]);
}

/** Same policy/style contract for the translation-only approval shortcut. */
export function briefKey(
  model: PackModel,
  context: ReviewContext,
  referenceIds?: string[],
): string {
  return hashInputs(reviewInputs(model, context, referenceIds));
}

/**
 * The last approval when the selected revision is the approved one moved as a whole,
 * such as by a pivot fix, with the same brief, acceptance and references.
 */
function movedApproval(
  packId: string,
  model: PackModel,
  bytes: Buffer,
  context: ReviewContext,
): { review: ModelReviewRecord; offset: [number, number, number] } | undefined {
  const review = (model.reviews ?? []).filter((item) => item.mode === "ready").at(-1);
  if (
    review?.verdict !== "ready" ||
    review.briefKey !== briefKey(model, context, review.referenceIds) ||
    review.revisionId === model.selectedRevisionId ||
    !model.revisions.some((item) => item.id === review.revisionId)
  )
    return undefined;
  try {
    const offset = glbOffset(readModelBytes(packId, model.id, review.revisionId), bytes);
    // glTF is Y-up; the builder and the checks work in Blender's Z-up axes.
    return offset ? { review, offset: [offset[0], -offset[2], offset[1]] } : undefined;
  } catch {
    return undefined;
  }
}

/** The last review in this mode when it judged exactly what would be judged now. */
export function currentReview(
  model: PackModel,
  mode: ReviewMode,
  context: ReviewContext,
): ModelReviewRecord | undefined {
  const last = (model.reviews ?? []).filter((review) => review.mode === mode).at(-1);
  return last?.key &&
    last.revisionId === model.selectedRevisionId &&
    last.key === reviewKey(model, context, last.referenceIds)
    ? last
    : undefined;
}

/**
 * Colour variants built from the same pack module versions export the same parts,
 * triangles and size; those candidates share one set of close-ups.
 */
function geometryPrint(revision: ModelRevision, bytes: Buffer): string | undefined {
  try {
    const { parts, dimensions } = inspectGlbComplexity(bytes);
    return JSON.stringify([
      Object.entries(revision.modules ?? {}).sort(),
      parts.map((part) => [part.name, part.triangles]),
      dimensions?.map((value) => Math.round(value * 1000)),
    ]);
  } catch {
    return undefined;
  }
}

/** Automatic checks on the selected revision, reusing the build's measurements when they match. */
async function checkModel(
  model: PackModel,
  pack: Pack,
  bytes: Buffer,
  abortSignal?: AbortSignal,
): Promise<ModelChecks> {
  try {
    const facts = knownCheckFacts(bytes) ?? (await readyReviewer.measure(bytes, abortSignal));
    abortSignal?.throwIfAborted();
    return evaluateChecks(
      facts,
      await inspectGlbValidation(bytes),
      model.acceptance,
      effectiveTriangleBudget(pack, model),
      model.name,
      bytes,
      undefined,
      matchingTiles(pack, model.id),
    );
  } catch (cause) {
    abortSignal?.throwIfAborted();
    return unavailableChecks(cause instanceof Error ? cause.message : String(cause));
  }
}

const reasonOf = (cause: unknown) =>
  cause instanceof Error ? cause.message.slice(0, 300) : String(cause);

type Candidate = {
  model: PackModel;
  revision: ModelRevision;
  bytes: Buffer;
  checks?: ModelChecks;
  /** The report of its review sheet's render. */
  report?: Render["report"];
  /** The render of its close-ups, unless there was nothing to show up close. */
  contacts?: Render;
  portrait?: true;
  twin?: Candidate;
  playback?: Playback;
  /** It has clips, which this review was asked not to play. */
  stills?: true;
};

/**
 * Reviews the selected revisions: blockouts before detailing, or finished models before
 * they can be marked ready. Checks and unchanged verdicts settle what they can first; the
 * renders of the rest go to `open`, whose reviewer answers through recordVerdicts.
 */
export async function reviewModels(
  packId: string,
  modelIds: readonly string[],
  mode: ReviewMode,
  options: {
    /** The builder's note on what changed and where to look. */
    scope?: string;
    /** Judge animated models by their renders alone. One approved so does not become ready. */
    stills?: boolean;
    abortSignal?: AbortSignal | undefined;
    /** Takes the renders and returns the review's ID. Without it passing the checks is enough. */
    open?:
      | ((review: OpenReview, candidates: ReviewCandidate[], images: ReviewImage[]) => string)
      | undefined;
  } = {},
): Promise<ReviewBatch> {
  const { abortSignal, open } = options;
  abortSignal?.throwIfAborted();
  const pack = getPack(packId);
  const assetHashes = new Map<string, string>();
  const context: ReviewContext = {
    pack,
    ...(options.scope !== undefined ? { scope: options.scope } : {}),
    assetHashes,
  };
  const ids = [...new Set(modelIds)];
  const many = ids.length > 1;
  const images: ReviewImage[] = [];
  const timing: Timing = {};
  const add = (key: keyof Timing, since: number) =>
    (timing[key] = (timing[key] ?? 0) + Math.round(performance.now() - since));
  const outcomes = new Map<string, ModelReview>();
  // Stage records until every asynchronous step of the batch has finished.
  const records = new Map<string, ModelReviewRecord>();
  const referenceIds = new Set<string>();
  const settle = (model: PackModel, review: Settled) =>
    outcomes.set(model.id, { modelId: model.id, name: model.name, ...review });
  // An animated model is unplayed whenever its review stops before playback, for any reason.
  const unplayed = (bytes: Uint8Array | undefined): { unplayed?: true } => {
    if (mode !== "ready" || !bytes) return {};
    try {
      return glbClips(bytes).length ? { unplayed: true } : {};
    } catch {
      return {};
    }
  };
  // A failed save costs only the picture.
  const labels = {
    review: "Review sheet",
    contacts: "Close-ups",
    expressions: "Expressions",
    portrait: "Portrait",
    playback: "Clip playback",
  };
  const show = (candidate: Candidate, view: keyof typeof labels, base64: string) => {
    const kind = labels[view];
    try {
      images.push({
        path: saveReviewImage(
          packId,
          candidate.model.id,
          candidate.revision.id,
          mode,
          view,
          base64,
        ),
        label: many ? `${kind}: ${candidate.model.name}` : kind,
        modelId: candidate.model.id,
      });
    } catch {
      // The others are still worth judging.
    }
  };

  // Unchanged verdicts and measured failures need no renders and no reviewer.
  const candidates: Candidate[] = [];
  for (const id of ids) {
    const model = pack.models.find((item) => item.id === id);
    const revision = model && selectedRevision(model);
    if (!model || !revision) {
      outcomes.set(id, {
        modelId: id,
        name: model?.name ?? id,
        verdict: "unavailable",
        reason: model ? "No selected revision." : "No such model in this pack.",
        defects: [],
      });
      continue;
    }
    let bytes: Buffer | undefined;
    let checked = false;
    try {
      // Even a cached approval requires the selected GLB to still be readable.
      bytes = readModelBytes(packId, model.id, revision.id);
      // With reviews off, an earlier "revise" no longer holds the model back.
      const last = open && currentReview(model, mode, context);
      if (last) {
        settle(model, {
          verdict: last.verdict,
          revisionId: revision.id,
          defects: last.defects,
          ...(last.face ? { face: last.face } : {}),
          reviewer: last.reviewer,
          carriedOver: true,
        });
        continue;
      }
      const checking = performance.now();
      const checks =
        mode === "ready" ? await checkModel(model, pack, bytes, abortSignal) : undefined;
      abortSignal?.throwIfAborted();
      checked = checks?.status === "pass";
      if (checks) add("checks", checking);
      if (checks?.status === "unavailable") {
        settle(model, {
          verdict: "unavailable",
          reason: `CatKit's automatic checks could not run: ${checks.reason}`,
          revisionId: revision.id,
          defects: [],
          unchecked: true,
          ...unplayed(bytes),
        });
        continue;
      }
      if (checks?.status === "fail") {
        settle(model, {
          verdict: "revise",
          revisionId: revision.id,
          defects: checks.errors,
          reviewer: checksReviewer,
          checks,
        });
        continue;
      }
      const moved = checks?.status === "pass" && movedApproval(packId, model, bytes, context);
      if (moved) {
        records.set(model.id, {
          ...moved.review,
          revisionId: revision.id,
          at: new Date().toISOString(),
          key: reviewKey(model, context, moved.review.referenceIds),
        });
        settle(model, {
          verdict: "ready",
          revisionId: revision.id,
          defects: [],
          reviewer: moved.review.reviewer,
          ...(moved.review.face ? { face: moved.review.face } : {}),
          carriedOver: true,
          moved: moved.offset,
          checks,
        });
        continue;
      }
      // Not saved as a review, so it is judged once reviews are back on.
      if (!open) {
        settle(model, {
          verdict: "ready",
          revisionId: revision.id,
          defects: [],
          reviewer: skippedReviewer,
          skipped: true,
          ...(checks ? { checks } : {}),
        });
        continue;
      }
      candidates.push({
        model,
        revision,
        bytes,
        ...(checks ? { checks } : {}),
      });
    } catch (cause) {
      abortSignal?.throwIfAborted();
      settle(model, {
        verdict: "unavailable",
        reason: reasonOf(cause),
        revisionId: revision.id,
        defects: [],
        ...(mode === "ready" && !checked ? { unchecked: true } : {}),
        ...unplayed(bytes),
      });
    }
  }

  // Variants sharing geometry share the close-ups; each still shows its own sheet.
  const leaders = new Map<string, Candidate>();
  const judged: Candidate[] = [];
  for (const [index, candidate] of candidates.entries()) {
    const { model, revision } = candidate;
    currentInvocation()?.progress(index + 1, candidates.length, model.name);
    const print =
      mode === "ready" && candidates.length > 1
        ? geometryPrint(revision, candidate.bytes)
        : undefined;
    const leader = print && leaders.get(print);
    if (leader) candidate.twin = leader;
    let portrait = false;
    try {
      const rendering = performance.now();
      const expressions = mode === "ready" ? glbExpressions(candidate.bytes) : [];
      portrait = mode === "ready" && needsPortrait(model, candidate.bytes, expressions);
      const views = [
        "review",
        ...(mode === "ready" && !candidate.twin
          ? ["contacts" as const, ...(expressions.length ? ["expressions" as const] : [])]
          : []),
        ...(portrait ? ["portrait" as const] : []),
      ] as const;
      for (const view of views) {
        const render = await readyReviewer.render({
          model: candidate.bytes,
          view,
          ...(abortSignal ? { abortSignal } : {}),
        });
        abortSignal?.throwIfAborted();
        if (view === "contacts" && render.contactLayout?.panels.length === 0) {
          // Without places to show, Blender draws the whole model, as the sheet already does.
          continue;
        }
        if (view === "review") candidate.report = render.report;
        if (view === "contacts") candidate.contacts = render;
        if (view === "portrait") candidate.portrait = true;
        show(candidate, view, render.previewBase64);
      }
      add("reviewRender", rendering);
    } catch (cause) {
      abortSignal?.throwIfAborted();
      settle(model, {
        verdict: "unavailable",
        reason: reasonOf(cause),
        revisionId: revision.id,
        defects: [],
        ...(portrait ? { incompleteFace: true as const } : {}),
        ...unplayed(candidate.bytes),
      });
      continue;
    }
    // An animated model is played in CatKit's viewport before it can be ready.
    const animated = mode === "ready" && glbClips(candidate.bytes).length > 0;
    if (animated && options.stills) candidate.stills = true;
    else if (animated) {
      const playing = performance.now();
      try {
        candidate.playback = await readyReviewer.play(packId, model.id, revision.id, abortSignal);
        abortSignal?.throwIfAborted();
      } catch (cause) {
        abortSignal?.throwIfAborted();
        // Nothing was judged, so nothing is wrong with the model: the review could not finish.
        add("playback", playing);
        settle(model, {
          verdict: "unavailable",
          reason: `The review could not play its clips in CatKit's viewport, so it judged nothing: ${reasonOf(cause)} Review again once that is solved.`,
          revisionId: revision.id,
          defects: [],
          unplayed: true,
        });
        continue;
      }
      add("playback", playing);
      show(candidate, "playback", candidate.playback.base64);
    }
    judged.push(candidate);
    if (print && !leader) leaders.set(print, candidate);
  }

  if (judged.length && open) {
    const most = mostReferences(judged.length);
    let taken = 0;
    for (const { id, name, path } of [
      ...judged.flatMap(({ model }) => model.references),
      ...reviewPackReferences(
        pack,
        judged.flatMap(({ model }) => requestMentions(model.brief, pack, model.id)),
      ),
    ]) {
      if (taken >= most) break;
      referenceIds.add(id);
      // A missing reference file costs that image, and the next one takes its place.
      try {
        const bytes = readAssetBytes(packId, path);
        assetHashes.set(path, createHash("sha256").update(bytes).digest("hex"));
        images.push({ path, label: `Reference: ${name}` });
        taken += 1;
      } catch {
        assetHashes.set(path, "unavailable");
      }
    }
    const seen = [...referenceIds];
    const inputs = judged.map((candidate) => candidateInput(candidate, mode));
    const awaiting = open(
      {
        packId,
        mode,
        ...(options.scope !== undefined ? { scope: options.scope } : {}),
        candidates: judged.map(({ model, revision, portrait, playback, stills }, index) => ({
          modelId: model.id,
          revisionId: revision.id,
          key: reviewKey(model, context, seen),
          ownKey: ownKey(model, context, seen),
          briefKey: briefKey(model, context, seen),
          referenceIds: seen,
          findings: inputs[index]!.findings,
          measured: playback?.clips.flatMap((clip) => clip.defects) ?? [],
          portrait: Boolean(portrait),
          ...(stills ? { unplayed: true as const } : {}),
        })),
      },
      inputs,
      images,
    );
    for (const { model, revision, checks } of judged)
      settle(model, {
        verdict: "unavailable",
        reason: "Its renders wait for a verdict.",
        revisionId: revision.id,
        defects: [],
        awaiting,
        ...(checks ? { checks } : {}),
      });
  }
  abortSignal?.throwIfAborted();
  const freshHashes = new Map<string, string>();
  const changes = [...outcomes.values()].flatMap((review) => {
    const { modelId, revisionId } = review;
    const { status } = settleReview(review, mode);
    const record = records.get(modelId);
    if (!revisionId || (!record && !status)) return [];
    const model = pack.models.find((item) => item.id === modelId)!;
    const last = review.carriedOver
      ? model.reviews?.findLast((item) => item.mode === mode)
      : undefined;
    const refs = record?.referenceIds ?? last?.referenceIds ?? [...referenceIds];
    const key = ownKey(model, context, refs);
    return [
      {
        modelId,
        revisionId,
        ...(status ? { status } : {}),
        ...(record ? { record } : {}),
        isCurrent: (pack: Pack, current: PackModel) =>
          key === ownKey(current, { ...context, pack, assetHashes: freshHashes }, refs),
      },
    ];
  });
  const superseded = changes.length
    ? commitReviews(packId, changes, abortSignal)
    : new Map<string, Superseded>();
  return {
    mode,
    reviews: ids.map((id) => {
      const review = outcomes.get(id)!;
      return { ...review, ...settleReview(review, mode, superseded.get(id)) };
    }),
    images,
    timingMs: timing,
  };
}

/** What the reviewer is told about one candidate. */
function candidateInput(
  { model, report, contacts, twin }: Candidate,
  mode: ReviewMode,
): ReviewCandidate {
  const last = (model.reviews ?? []).filter((review) => review.mode === mode).at(-1);
  return {
    id: model.id,
    name: model.name,
    brief: model.brief,
    findings: last?.defects ?? [],
    measurements: {
      triangles: report!.triangles,
      materials: report!.materials.length,
      size: report!.bounds.size,
    },
    ...(contacts && {
      contacts: contacts.contactLayout?.panels.map(({ kind, parts }) => ({ kind, parts })) ?? [],
    }),
    ...(twin?.contacts && { twinOf: twin.model.name }),
  };
}
