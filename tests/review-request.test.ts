import assert from "node:assert/strict";
import { test } from "node:test";
import { requestMentions, reviewPackReferences } from "../src/engine/lib/review-request.ts";

test("a brief names pack models and references by tag or full name", () => {
  const reference = (id: string, name: string) => ({ id, name, note: "", path: "", createdAt: "" });
  const model = (id: string, name: string) => ({
    id,
    name,
    brief: "",
    tags: [],
    status: "ready" as const,
    references: [reference(`${id}-ref`, `${name} sketch`)],
    revisions: [],
    selectedRevisionId: null,
  });
  const pack = {
    references: [reference("mood", "Moodboard")],
    models: [model("a", "Lantern"), model("b", "Cup"), model("c", "Chess Set – Black")],
  } as never;
  assert.deepEqual(
    requestMentions(
      "Match @{lantern} and @{pack reference: Moodboard}, like the chess set – black one; a cup of tea.",
      pack,
      "x",
    ).map(({ kind, id }) => `${kind}:${id}`),
    ["model:a", "reference:mood", "model:c"],
  );
  // The model under review is never its own reference.
  assert.deepEqual(requestMentions("@{Lantern}", pack, "a"), []);
  assert.deepEqual(
    requestMentions("@{model reference: Cup sketch}", pack, "a").map((item) => item.id),
    ["b-ref"],
  );
});

test("a review gets the pack-wide references and its own concept sheet, not other models'", () => {
  const reference = (name: string) => ({
    id: name,
    name,
    note: "",
    path: `references/${name}.png`,
  });
  const model = (name: string, brief: string) => ({ id: name, name, brief, references: [] });
  const pack = {
    references: [
      reference("Game concept"),
      reference("Concept – Enemies"),
      reference("Concept – Birds"),
    ],
    models: [
      model("Roof Wedge", "Warm roof tile."),
      model("Bat", "Concept: @{pack reference: Concept – Enemies}, figure 3."),
      model("Bird", "Concept: @{Pack Reference: concept – birds}."),
    ],
  } as unknown as Parameters<typeof reviewPackReferences>[0];
  const names = (models: string) =>
    reviewPackReferences(
      pack,
      requestMentions(pack.models.find((item) => item.name === models)!.brief, pack, models),
    ).map((item) => item.name);
  assert.deepEqual(names("Roof Wedge"), ["Game concept"]);
  assert.deepEqual(names("Bat"), ["Concept – Enemies", "Game concept"]);
});
