import { z } from "zod";
import { removals, removeFromPack, restoreRemoved } from "../../main/pack-removal.ts";
import {
  getPack,
  renameCapture,
  setPackCover,
  updateDocument,
  updateModelReference,
  updateReference,
} from "../../main/store.ts";
import { CatkitError } from "../../shared/errors.ts";
import { findNamed } from "../names.ts";
import { operation } from "../operation.ts";

const packId = z.string().uuid();
const some = z.array(z.string().min(1)).max(500).default([]);

/** Skies and captures are known by their path; their name works too. */
function paths(given: string[], items: { id: string; name: string }[], kind: string): string[] {
  return given.map((one) => findNamed(one, items, kind).id);
}

const captureName = (names: Record<string, string> | undefined, path: string) =>
  names?.[path] ?? path.slice(path.lastIndexOf("/") + 1);

type Taken = ReturnType<typeof removeFromPack>;

/** How many of each went or came back, and the first names. */
function counts({
  models,
  scenes,
  palettes,
  references,
  documents,
  skies,
  captures,
  pieces,
}: Taken) {
  const placed = pieces.reduce((sum, { objects }) => sum + objects.length, 0);
  const names = [...models, ...scenes, ...palettes, ...references, ...documents, ...skies].map(
    ({ item }) => item.name,
  );
  const kinds = { models, scenes, palettes, references, documents, skies, captures };
  return {
    ...Object.fromEntries(
      Object.entries(kinds).flatMap(([kind, list]) => (list.length ? [[kind, list.length]] : [])),
    ),
    ...(placed && { copiesInScenes: placed }),
    names: names.slice(0, 12),
  };
}

export const tidyOperations = [
  operation({
    name: "remove_from_pack",
    summary: "Take models, scenes, references or other items out of a pack",
    description:
      "Take items out of a pack, many in one call: models (with their copies in every scene), scenes, palettes, references, documents, skies and captures. Their files stay, and restore_removed puts them back with everything they had.",
    kind: "write",
    cli: { path: "pack remove", positional: ["packId"] },
    targets: (input) => [
      ...((input.modelIds as string[] | undefined) ?? []).map((id) => ({
        kind: "model" as const,
        id,
      })),
      ...((input.sceneIds as string[] | undefined) ?? []).map((id) => ({
        kind: "scene" as const,
        id,
      })),
    ],
    input: z
      .object({
        packId,
        modelIds: some.describe("Models, by ID or name. The other lists take names too."),
        sceneIds: some.describe("Scenes. One must stay."),
        paletteIds: some,
        referenceIds: some.describe("References of the pack or of its models."),
        documentIds: some,
        skies: some.describe("HDRI skies no scene is lit by."),
        captures: some.describe("Captures, by path or name."),
      })
      .refine(
        ({ packId: _packId, ...lists }) => Object.values(lists).some((list) => list.length),
        "Name something to remove.",
      ),
    run({ packId, skies, captures, ...ids }) {
      const pack = getPack(packId);
      const removed = removeFromPack(packId, {
        ...ids,
        skies: paths(
          skies,
          (pack.hdris ?? []).map(({ path, name }) => ({ id: path, name })),
          "sky",
        ),
        captures: paths(
          captures,
          pack.captures.map((path) => ({ id: path, name: captureName(pack.captureNames, path) })),
          "capture",
        ),
      });
      return {
        data: {
          removed: counts(removed),
          undo: `restore_removed { packId: "${packId}", removalId: "${removed.id}" }`,
        },
      };
    },
  }),
  operation({
    name: "restore_removed",
    summary: "Put back what was taken out of a pack",
    description:
      "Undo a remove_from_pack: the one named, or the latest. Its items return with their versions, their places in scenes and their groups.",
    kind: "write",
    annotations: { destructiveHint: false },
    cli: { path: "pack put-back", positional: ["packId"] },
    targets: () => [],
    input: z.object({
      packId,
      removalId: z.string().uuid().optional().describe("The latest removal when left out."),
    }),
    run({ packId, removalId }) {
      const restored = counts(restoreRemoved(packId, removalId));
      return { data: { restored, removalsLeft: removals(packId).length } };
    },
  }),
  operation({
    name: "edit_reference",
    summary: "Rename a reference or document, or change its note",
    description: "Change the name or note of a reference image, a model's reference or a document.",
    kind: "write",
    annotations: { destructiveHint: false },
    cli: { path: "reference edit", positional: ["referenceId"] },
    targets: () => [],
    input: z
      .object({
        packId,
        referenceId: z.string().uuid().optional().describe("A reference's ID or name."),
        documentId: z.string().uuid().optional().describe("Or a document's."),
        name: z.string().trim().min(1).max(120).optional(),
        note: z.string().max(4000).optional(),
      })
      .refine(({ referenceId, documentId }) => !referenceId !== !documentId, {
        message: "Name a reference or a document.",
      })
      .refine(({ name, note }) => name !== undefined || note !== undefined, {
        message: "Give a new name or note.",
      }),
    run({ packId, referenceId, documentId, ...change }) {
      if (documentId) updateDocument(packId, documentId, change);
      else {
        const pack = getPack(packId);
        const owner = pack.references.some(({ id }) => id === referenceId)
          ? undefined
          : pack.models.find(({ references }) => references.some(({ id }) => id === referenceId));
        if (owner) updateModelReference(packId, owner.id, referenceId!, change);
        else updateReference(packId, referenceId!, change);
      }
      return { data: { ...(referenceId ? { referenceId } : { documentId }), ...change } };
    },
  }),
  operation({
    name: "edit_capture",
    summary: "Rename a capture, or make it the pack's cover",
    description: "Name one of the pack's captures, or show it as the pack's cover.",
    kind: "write",
    annotations: { destructiveHint: false },
    cli: { path: "capture edit", positional: ["capture"] },
    targets: () => [],
    input: z.object({
      packId,
      capture: z.string().min(1).describe("Its path or name."),
      name: z.string().trim().min(1).max(120).optional(),
      cover: z.boolean().optional().describe("false goes back to the latest capture."),
    }),
    run({ packId, capture, name, cover }) {
      if (name === undefined && cover === undefined)
        throw new CatkitError("bad_input", "Give a new name, or set cover.");
      const pack = getPack(packId);
      const [path] = paths(
        [capture],
        pack.captures.map((path) => ({ id: path, name: captureName(pack.captureNames, path) })),
        "capture",
      );
      if (name !== undefined) renameCapture(packId, path!, name);
      if (cover) setPackCover(packId, path!);
      else if (cover === false && pack.coverCapture === path) setPackCover(packId, null);
      return {
        data: {
          capture: path,
          name: captureName(getPack(packId).captureNames, path!),
          cover: getPack(packId).coverCapture === path,
        },
      };
    },
  }),
];
