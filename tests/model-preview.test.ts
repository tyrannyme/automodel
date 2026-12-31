import assert from "node:assert/strict";
import { test } from "node:test";
import { compactReport } from "../src/engine/lib/model-preview.ts";

test("the geometry summary lists clips on an armature the model brought", () => {
  const report = {
    coordinateSystem: "Z up",
    meshCount: 1,
    vertices: 8,
    triangles: 12,
    bounds: { min: [0, 0, 0], max: [1, 1, 1], size: [1, 1, 1] },
    objects: [],
    materials: [],
    warnings: [],
    clips: [],
    rigClips: [{ name: "run", loop: true, seconds: 0.4167, rig: "Armature" }],
  } as unknown as Parameters<typeof compactReport>[0];
  const summary = compactReport(report) as Record<string, unknown>;
  assert.deepEqual(summary.rigClips, report.rigClips);
  assert.equal("clips" in summary, false);
  assert.match(String(summary.clipsNext), /play_model_clips/);
});
