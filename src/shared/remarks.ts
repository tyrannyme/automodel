import { z } from "zod";

/**
 * What a person says about a pack from the app, for whichever agent works on it: a line, with
 * the marks they drew on the view and what they had selected.
 */
const words = z.string().trim().min(1).max(4000);
const name = z.string().max(200);
const point = z.tuple([z.number(), z.number()]);
const xyz = z.tuple([z.number(), z.number(), z.number()]);
const id = z.string().uuid();

const camera = z.object({
  position: xyz,
  target: xyz,
  projection: z.enum(["perspective", "orthographic"]),
  fov: z.number(),
  viewHeight: z.number().optional(),
});

/** What the person looked at when they said it. */
const viewSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("scene"),
    sceneId: id,
    scene: name,
    camera: camera.optional(),
  }),
  z.object({
    kind: z.literal("model"),
    modelId: id,
    model: name,
    revisionId: id.optional(),
    camera: camera.optional(),
  }),
]);

/** One mark on the picture; positions are percentages of it from the top left. */
const markSchema = z.object({
  mark: z.number().int(),
  kind: z.enum(["box", "circle", "arrow", "note"]),
  color: z.string().max(20),
  text: z.string().max(1000).optional(),
  from: point.optional(),
  to: point.optional(),
  at: point.optional(),
  box: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional(),
  pointsAt: z
    .array(z.object({ instanceId: name.optional(), name, parts: z.array(name).max(8) }))
    .max(8)
    .optional(),
});

/** What the app sends. */
export const newRemarkSchema = z
  .object({
    text: z.string().trim().max(4000).default(""),
    view: viewSchema.optional(),
    marks: z.array(markSchema).max(60).default([]),
    /** The models, or copies of them in the scene, that were selected. */
    picks: z
      .array(z.object({ modelId: id, model: name, objectId: name.optional() }))
      .max(60)
      .default([]),
  })
  .refine(({ text, marks }) => text || marks.length, "Write something, or draw on the view.");
export type NewRemark = z.input<typeof newRemarkSchema>;

export const remarkStates = ["waiting", "answered", "done"] as const;
/** waiting: an agent should act. answered: the person should look. done: settled. */
export type RemarkState = (typeof remarkStates)[number];

/** Who writes as the person. */
export const thePerson = "person";

export const remarkSchema = z.object({
  id,
  createdAt: z.string(),
  updatedAt: z.string(),
  state: z.enum(remarkStates),
  text: z.string().max(4000),
  view: viewSchema.optional(),
  marks: z.array(markSchema).max(60),
  picks: z.array(z.object({ modelId: id, model: name, objectId: name.optional() })).max(60),
  /** Whether the marked view was saved beside it. */
  picture: z.boolean(),
  /** The agent that last read it whole. */
  readBy: name.optional(),
  answers: z.array(z.object({ by: name, at: z.string(), text: words })).max(100),
});
export type Remark = z.infer<typeof remarkSchema>;
