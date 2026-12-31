import assert from "node:assert/strict";
import { test } from "node:test";
import { glbSpots } from "../src/shared/glb-spots.ts";
import { writeGlb } from "../src/shared/glb.ts";
import { evaluateChecks } from "../src/engine/lib/model-checks.ts";

test("a spot inherits the hinge's rest pose and satisfies required parts", () => {
  const glb = writeGlb({
    nodes: [
      { name: "Arm_joint", translation: [0, 2, 0], children: [1] },
      { name: "Arm", children: [2] },
      { name: "socket_lamp", translation: [1, 0, 0] },
    ],
  });
  assert.deepEqual(glbSpots(glb), {
    spots: [{ name: "socket_lamp", position: [1, 2, 0], rotation: [0, 0, 0, 1] }],
    errors: [],
  });
  const report = evaluateChecks(
    { objects: [], materials: [], parts: 0 },
    undefined,
    { requiredParts: ["socket_lamp"] },
    undefined,
    undefined,
    glb,
  );
  assert.ok(report.passed.includes("required parts"));
});
test("reject duplicate, renamed, scaled, mirrored and displaced sockets", () => {
  const { errors } = glbSpots(
    writeGlb({
      nodes: [
        { translation: [0, 1, 0], children: [1] },
        { name: "socket_end_R", scale: [-1, 2, 1] },
        { name: "socket_end_R" },
        { name: "socket_end_R.001" },
      ],
    }),
  );
  assert.equal(errors.length, 5);
});
test("a part made with Flesh is a hinge where it only has a point to turn around", () => {
  const cannon = (generator: string, more: object = {}) =>
    glbSpots(
      writeGlb({
        asset: { version: "2.0", generator },
        nodes: [
          { name: "barrel", translation: [0, 0.4, 0], ...more, children: [1] },
          { name: "socket_muzzle", translation: [0, 0.1, 0.3] },
        ],
      }),
    );
  assert.deepEqual(cannon("flesh"), {
    spots: [{ name: "socket_muzzle", position: [0, 0.5, 0.3], rotation: [0, 0, 0, 1] }],
    errors: [],
  });
  assert.equal(cannon("Khronos glTF Blender I/O").errors.length, 1);
  assert.equal(cannon("flesh", { rotation: [1, 0, 0, 0] }).errors.length, 1);
});
