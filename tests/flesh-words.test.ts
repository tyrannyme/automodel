import assert from "node:assert/strict";
import { test } from "node:test";
import { adviceForFlesh, withoutBlender } from "../src/engine/lib/flesh-words.ts";

test("a text without Blender keeps its other paragraphs and drops the headings left empty", () => {
  assert.equal(
    withoutBlender(
      "# Style\n\nRound it.\n\n## Code\n\nWrite:\n\n```\nbpy.ops\n```\n\n## Look\n\n- Far away.\n- In Blender.",
    ),
    "# Style\n\nRound it.\n\n## Look\n\n- Far away.",
  );
  assert.equal(
    adviceForFlesh("No bones. Build it with catkit_add_humanoid."),
    "No bones. Make its bones with `person(…)`.",
  );
});
