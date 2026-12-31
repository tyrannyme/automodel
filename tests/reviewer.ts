import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { TestContext } from "node:test";
import type { CheckFacts } from "../src/engine/lib/model-checks.ts";
import {
  readyReviewer,
  recordVerdicts,
  reviewModels,
  type ModelReview,
  type OpenReview,
  type ReviewBatch,
  type ReviewCandidate,
  type ReviewImage,
  type ReviewMode,
} from "../src/engine/lib/ready-review.ts";

/** Measurements of a sound model: the automatic checks pass. */
export const soundFacts: CheckFacts = {
  objects: [
    { name: "Body", triangles: 12, degenerate: 0, min: [-0.5, -0.5, 0], max: [0.5, 0.5, 1] },
  ],
  materials: ["Wood"],
  parts: 1,
  bounds: { min: [-0.5, -0.5, 0], max: [0.5, 0.5, 1] },
  touch: 0.01,
  pairs: [],
  floating: [],
  overlaps: [],
  gaps: [],
  inverted: [],
};

export const rendered = (previewBase64 = "AAAA") => ({
  report: {
    coordinateSystem: "Z-up" as const,
    meshCount: 1,
    vertices: 8,
    triangles: 12,
    bounds: { min: [0, 0, 0], max: [1, 1, 1], size: [1, 1, 1] },
    objects: [],
    materials: [],
    warnings: [],
  },
  previewBase64,
});

export const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aU1sAAAAASUVORK5CYII=";

export const fixture = (name: string) =>
  fs.readFileSync(new URL(`../fixtures/${name}`, import.meta.url));

export const cleanFace = {
  forehead: "clean",
  brow: "clean",
  hairline: "hidden: bald",
  eyes: "clean",
  nose: "clean",
  mouth: "clean",
  ears: "clean",
  neckSeam: "clean",
};

interface Asked {
  review: OpenReview;
  candidates: ReviewCandidate[];
  images: ReviewImage[];
}
type Entry = Record<string, unknown>;
interface Asking {
  mode?: ReviewMode;
  /** With reviews off, passing the checks is enough. */
  off?: boolean;
  scope?: string;
  stills?: boolean;
  abortSignal?: AbortSignal;
}

/**
 * Reviews in a data folder of their own, with the checks and the viewport stubbed and a reviewer
 * that `answer` speaks for. `views` lists what was rendered, `asked` what the reviewer got.
 */
export function reviewBench(t: TestContext) {
  const before = process.env.CATKIT_DATA_DIR;
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "catkit-review-"));
  process.env.CATKIT_DATA_DIR = directory;
  const stubs = { ...readyReviewer };
  t.after(() => {
    Object.assign(readyReviewer, stubs);
    if (before === undefined) delete process.env.CATKIT_DATA_DIR;
    else process.env.CATKIT_DATA_DIR = before;
    fs.rmSync(directory, { recursive: true, force: true });
  });
  const bench = {
    directory,
    views: [] as string[],
    asked: [] as Asked[],
    answer: (_candidate: ReviewCandidate): Entry | undefined => ({ verdict: "ready" }),
    async review(
      packId: string,
      models: string[],
      { mode = "ready", off, ...options }: Asking = {},
    ): Promise<ReviewBatch> {
      let asked: Asked | undefined;
      const batch = await reviewModels(packId, models, mode, {
        ...options,
        ...(!off && {
          open(review, candidates, images) {
            asked = { review, candidates, images: [...images] };
            bench.asked.push(asked);
            return "review-1";
          },
        }),
      });
      if (!asked) return batch;
      const verdicts = new Map(
        asked.candidates.flatMap((candidate) => {
          const entry = bench.answer(candidate);
          return entry ? [[candidate.id, entry] as const] : [];
        }),
      );
      const recorded = recordVerdicts(asked.review, verdicts, "A tester");
      return {
        ...batch,
        reviews: batch.reviews.map(
          (review) => recorded.find(({ modelId }) => modelId === review.modelId) ?? review,
        ),
      };
    },
    /** The outcome of a review of one model. */
    async one(packId: string, model: string, options: Asking = {}): Promise<ModelReview> {
      return (await bench.review(packId, [model], options)).reviews[0]!;
    },
  };
  readyReviewer.measure = async () => soundFacts;
  readyReviewer.render = async ({ view }) => {
    bench.views.push(view ?? "perspective");
    return rendered();
  };
  readyReviewer.play = async () => {
    throw new Error("Nothing plays clips here.");
  };
  return bench;
}
