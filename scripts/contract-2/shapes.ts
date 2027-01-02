/** Short ways to write JSON Schemas, and the shapes that several operations share. */
import fs from "node:fs";

export type Schema = Record<string, any>;
/** A text is the description. An object has more keywords. */
type Given = string | Schema;

const made = (base: Schema, given: Given[]): Schema =>
  Object.assign(
    { ...base },
    ...given.map((it) => (typeof it === "string" ? { description: it } : it)),
  );

export const text = (...given: Given[]) => made({ type: "string" }, given);
export const int = (...given: Given[]) => made({ type: "integer" }, given);
export const number = (...given: Given[]) => made({ type: "number" }, given);
export const bool = (...given: Given[]) => made({ type: "boolean" }, given);
export const yes = (...given: Given[]) => made({ type: "boolean", const: true }, given);
export const oneOf = (values: string, ...given: Given[]) =>
  made({ type: "string", enum: values.split("|") }, given);
export const list = (items: Schema, ...given: Given[]) => made({ type: "array", items }, given);
export const either = (options: Schema[], ...given: Given[]) => made({ anyOf: options }, given);
/** An object with names of the caller's own. */
export const names = (value: Schema, ...given: Given[]) =>
  made({ type: "object", additionalProperties: value }, given);
/** `"name?"` can be left out. */
export const object = (fields: Record<string, Schema>, ...given: Given[]) => {
  const required = Object.keys(fields).filter((name) => !name.endsWith("?"));
  const properties = Object.fromEntries(
    Object.entries(fields).map(([name, schema]) => [name.replace("?", ""), schema]),
  );
  return made({ type: "object", properties, ...(required.length && { required }) }, given);
};
export const page = (item: Schema, ...given: Given[]) =>
  object({ total: int(), items: list(item), "next?": text() }, ...given);

// Inputs. `id` and `null` become `limits`, as an input's schema doesn't show them.

/** A name or an ID. */
export const named = (...given: Given[]) => made({ type: "string", id: true }, given);
export const orNull = (schema: Schema): Schema => ({ ...schema, null: true });
/** A model's version, by its ID or its number. */
export const version = (...given: Given[]) => either([int({ minimum: 1 }), named()], ...given);
export const color = (...given: Given[]) => text({ pattern: "^#[0-9a-fA-F]{6}$" }, ...given);
export const xyz = (...given: Given[]) => list(number(), { minItems: 3, maxItems: 3 }, ...given);
export const moduleName = (...given: Given[]) =>
  text({ pattern: "^[a-z][a-z0-9_]{0,47}$" }, ...given);
export const effectName = (...given: Given[]) =>
  text({ pattern: "^[a-z][a-z0-9_]{0,63}$" }, ...given);
export const hashOf = (...given: Given[]) => text({ pattern: "^[a-f0-9]{16}$" }, ...given);
export const from = { "from?": int({ default: 0, minimum: 0 }, "The first one's place.") };
/** Where a file goes that the caller asked for. */
export const writes = (what: string) => ({
  "to?": text({ minLength: 1 }, what),
  "overwrite?": bool("Replace a file that is there."),
});
export const writesPicture = writes(
  "Also write the picture here: a folder, or a file ending in .png.",
);

// What the format has saved.

const format: { definitions: Record<string, Schema> } = JSON.parse(
  fs
    .readFileSync(new URL("../../docs/format-2/pack.schema.json", import.meta.url), "utf8")
    .replaceAll(
      /#\/definitions\/([a-z])/g,
      (_all, first: string) => `#/definitions/${first.toUpperCase()}`,
    ),
);
export const ref = (name: string, ...given: Given[]) =>
  made({ $ref: `#/definitions/${name}` }, given);

/** The format's definition of this name, whose first letter may be a capital. */
export function saved(name: string): Schema {
  const found = format.definitions[name[0]!.toLowerCase() + name.slice(1)];
  if (!found) throw new Error(`Nothing is called ${name}.`);
  return found;
}

/** An object of the format's, with other fields. A field that is undefined goes. */
export function changed(schema: Schema, fields: Record<string, Schema | undefined>): Schema {
  const properties = { ...schema.properties };
  const required = new Set<string>(schema.required);
  for (const [key, value] of Object.entries(fields)) {
    const name = key.replace("?", "");
    delete properties[name];
    required.delete(name);
    if (!value) continue;
    properties[name] = value;
    if (!key.endsWith("?")) required.add(name);
  }
  return { ...schema, properties, required: [...required] };
}

/** With every field of it optional. */
export const partly = (schema: Schema): Schema => ({ ...schema, required: [] });

// What answers share. Those named here or in the format are `definitions`.

export const id = ref("Id");
export const time = ref("Time");
export const hash = ref("Hash");
export const thing = ref("Named");
export const file = ref("File");
export const place = ref("Vector3");
export const status = oneOf("planned|in-progress|ready");
const three = { minItems: 3, maxItems: 3 };
export const size = list(number(), three, "Along X, Y and Z, in metres, with Y up.");
const pixels = { width: int(), height: int() };

export const shared: Record<string, Schema> = {
  Named: object({ id, name: text() }),
  Version: object({ id, number: int({ minimum: 1 }) }, "A version of a model."),
  File: text("An absolute path on this computer."),
  JobId: text({ pattern: "^job-[0-9a-f]{12}$" }),
  ReviewId: text({ pattern: "^(review-[0-9a-f]{8}|fx-[0-9a-f-]{36})$" }),
  Error: object({ code: text(), message: text(), "next?": text() }),
  Checks: object(
    {
      status: oneOf("pass|fail|unavailable"),
      errors: list(text()),
      "notes?": list(text()),
      "reason?": text("Why the checks couldn't run."),
      "next?": text(),
    },
    "The automatic checks. fail makes a build's answer one that didn't pass.",
  ),
  Budget: object({ triangles: int(), source: oneOf("model|pack|default") }),
  Bounds: object({ min: place, max: place }),
  Release: object({
    "license?": text("Its first 240 characters."),
    "notes?": text("Its first 240 characters."),
    "keepPartNames?": yes(),
    "fbx?": bool({ const: false }),
    "scene?": thing,
    "next?": text("The call that gives the whole licence and notes, when one was cut."),
  }),
  World: object({ scene: thing, shot: thing, at: place }),
  Profile: object({
    "name?": text(),
    "website?": text(),
    "license?": text(),
    "about?": text(),
  }),
  Problem: object({
    problem: text(),
    "models?": int("How many it applies to."),
    "names?": list(text(), "The first 12 of them."),
    "fix?": text("The call that fixes it, with these models in it."),
  }),
  // In the order an agent should read it: how the pack looks, then what it holds.
  Pack: object({
    id,
    name: text(),
    "project?": object({ id: text(), name: text() }),
    "older?": int("Older copies behind it."),
    "olderOf?": thing,
    style: text(),
    "leadReference?": thing,
    "leadModels?": list(thing),
    triangleBudget: ref("Budget"),
    "noTextures?": yes(),
    palettes: list(
      object({
        id,
        name: text(),
        colors: list(
          object({
            name: text(),
            color: ref("Color"),
            "shadow?": ref("Color"),
            "highlight?": ref("Color"),
          }),
        ),
      }),
    ),
    "colourStarts?": list(
      object({
        character: text(),
        ...Object.fromEntries(
          ["main", "second", "dark", "light", "accent", "backdrop"].map((it) => [it, ref("Color")]),
        ),
      }),
      "While it has no style.",
    ),
    notes: list(object({ id, title: text() }), "Their texts are in pack notes."),
    references: page(object({ id, name: text(), note: text(), "model?": thing })),
    documents: page(
      object({ id, name: text(), note: text(), type: oneOf("md|pdf"), "pages?": int() }),
    ),
    "packRemarks?": page(
      object({ id, text: text("Its first 500 characters.") }),
      "What the person said about the pack as a whole and still waits for an agent.",
    ),
    "checkpoint?": ref("Checkpoint"),
    "states?": int("Kept states; pack states has them."),
    "world?": ref("World"),
    models: page(
      object({
        id,
        name: text(),
        status,
        "folder?": text(),
        "role?": oneOf("scene-support"),
        "brief?": text("With query."),
      }),
      "Unfinished ones first, then the last changed.",
    ),
    modules: list(
      object({ name: text(), summary: text(), importers: int(), "outdated?": int() }),
      "outdated says how many models an older version of it is in.",
    ),
    effectSets: list(object({ name: text(), effects: int() })),
    skies: list(thing),
    scenes: page(object({ id, name: text(), objects: int() })),
    captures: page(object({ id, "name?": text() })),
    "profile?": ref("Profile"),
    release: ref("Release"),
    "more?": object(
      { "palettes?": int(), "modules?": int(), "effectSets?": int(), "skies?": int() },
      "How many of each didn't fit. query finds them by name.",
    ),
    "next?": text("The call for the whole style, when it was cut."),
  }),
  Model: object({
    id,
    name: text(),
    status,
    "folder?": text(),
    "role?": oneOf("scene-support"),
  }),
  Geometry: object(
    {
      "coordinateSystem?": text(),
      meshCount: int(),
      vertices: int(),
      triangles: int(),
      bounds: object({ min: place, max: place, size: list(number(), three) }),
      materialCount: int(),
      imageCount: int(),
      meshesWithoutUV: int(),
      "clips?": list(
        object({
          name: text(),
          loop: bool(),
          seconds: number(),
          parts: list(text()),
          "expressions?": list(text()),
        }),
      ),
      "rigClips?": list(object({ name: text(), "loop?": bool(), seconds: number(), rig: text() })),
      "clipsNext?": text(),
      "expressions?": list(
        object({ name: text(), meshes: list(text()), vertices: int(), reach: number() }),
      ),
      "expressionsNext?": text(),
      "notes?": list(text(), "What is probably not meant, such as a part that hangs in the air."),
      "ideas?": list(text(), "What would make the model better."),
      "printed?": text("What the script printed, its last 4,000 characters."),
      fileBytes: int(),
      "warnings?": list(text()),
    },
    "Metres, in a script's axes: Y up, the front at +Z.",
  ),
  Validation: object(
    {
      status: oneOf("ok|issues|incomplete|failed"),
      "errors?": int(),
      "warnings?": int(),
      "infos?": int(),
      "hints?": int(),
      "truncated?": bool(),
      "issues?": list(
        object({
          code: text(),
          severity: int(),
          message: text(),
          "count?": int(),
          "in?": list(text()),
        }),
      ),
      "error?": text(),
      "guidance?": text(),
    },
    "What the glTF validator found.",
  ),
  InWorld: object({
    "onScreen?": list(
      int(),
      { minItems: 2, maxItems: 2 },
      "Width and height of the largest copy in pixels. Not there when it is out of the shot.",
    ),
    copies: int("Copies the scene holds. 0 when it stood there for the picture."),
    "notes?": list(text()),
  }),
  Built: object(
    {
      id,
      name: text(),
      "version?": ref("Version"),
      "status?": status,
      "triangles?": int(),
      "size?": size,
      "materials?": int(),
      "checks?": ref("Checks"),
      "clips?": list(object({ name: text(), seconds: number(), loop: bool() })),
      "printed?": text("What its script printed."),
      "world?": ref("InWorld"),
      "geometry?": ref("Geometry"),
      "validation?": ref("Validation"),
      "warnings?": list(text(), "What went wrong after it was saved, such as a picture."),
      "error?": ref("Error"),
    },
    "Only id, name and error for one that saved nothing. geometry and validation when it is the only one, and size when it isn't.",
  ),
  Builds: object({
    built: int(),
    failed: int(),
    checksFailed: int(),
    items: list(ref("Built")),
    "sheets?": list(text(), "What each picture shows, when there are several."),
    "next?": text(),
  }),
  Removed: object({
    kind: oneOf(
      "model|scene|palette|reference|document|sky|capture|film|note|module|effectSet|shot",
    ),
    "id?": id,
    name: text(),
  }),
  Importer: object({ id, name: text(), "outdated?": yes("Built with an older version.") }),
  Object: object({
    id,
    model: thing,
    ...Object.fromEntries(
      Object.entries<Schema>(saved("object").properties)
        .filter(([name]) => !["id", "model", "group"].includes(name))
        .map(([name, schema]) => [
          ["position", "rotation", "scale"].includes(name) ? name : `${name}?`,
          schema,
        ]),
    ),
    "group?": thing,
    "bounds?": ref("Bounds"),
    "ground?": number("The height of what is under it."),
  }),
  Fit: object({
    problems: int(),
    items: list(text(), "The first 12: spots left open, or tiles whose sides don't match."),
  }),
  Drawn: object({ drawn: int(), "hidden?": int(), "framed?": int() }),
  GroupInList: object({ id, name: text(), objects: int() }),
  Seam: object({
    changed: number("The share of pixels that change where a loop's end meets its start."),
    "fades?": bool(),
    "cause?": text(),
  }),
  EffectPreview: object({
    effect: text(),
    light: bool("On light. Each effect is on dark first."),
    bytes: int(),
    peak: names(number()),
    coverage: number(),
    warnings: list(text()),
    ticks: list(number()),
    distance: number(),
    clip: file,
  }),
  RemarkInList: object({
    id,
    pack: thing,
    state: oneOf("waiting|answered|done"),
    createdAt: time,
    text: text("Its first 300 characters."),
    "about?": { ...thing, description: "The scene or model on screen." },
    "marks?": int(),
    "picks?": int(),
    "answers?": int(),
    "takenBy?": text(),
  }),
  Remark: object({
    id,
    pack: thing,
    createdAt: time,
    updatedAt: time,
    state: oneOf("waiting|answered|done"),
    text: text(),
    "view?": object({
      kind: oneOf("scene|model"),
      id,
      name: text(),
      "version?": ref("Version"),
      "camera?": ref("Camera"),
      "pose?": object({ clip: text(), seconds: number() }, "The moment of a clip it was held in."),
    }),
    marks: list(
      object({
        mark: int(),
        kind: oneOf("box|circle|arrow|note"),
        color: oneOf("red|yellow|blue|white"),
        "text?": text(),
        "from?": ref("Point"),
        "to?": ref("Point"),
        "at?": ref("Point"),
        "box?": list(number(), { minItems: 4, maxItems: 4 }, "Left, top, right, bottom."),
        "place?": {
          ...ref("Vector3"),
          description: "The point it hangs on, in metres, in the space of what the view shows.",
        },
        "pointsAt?": list(
          object({
            "object?": id,
            name: text("The model's."),
            parts: list(text()),
            "place?": {
              ...ref("Vector3"),
              description:
                "In a scene: the same point in the model's own metres, as its script has it.",
            },
            "piece?": object(
              { number: int(), of: int(), size, center: place },
              "The loose piece of the first part that is under it, if the part has several. A script finds it by its number, from 1.",
            ),
          }),
          "What is under it, the likeliest first.",
        ),
      }),
      "Positions are percentages of the picture, from its top left.",
    ),
    picks: list(object({ model: thing, "object?": id }), "What was selected."),
    answers: list(object({ by: text(), at: time, text: text() })),
    "takenBy?": text(),
    "changed?": list(
      text(),
      "What is different now from what the person saw, such as a newer version or a part that is gone.",
    ),
    next: text(),
  }),
  Point: list(number(), { minItems: 2, maxItems: 2 }, "Across and down, in percent."),
  Verdict: object({
    "id?": id,
    name: text(),
    verdict: oneOf("ready|revise|unavailable"),
    "version?": either([ref("Version"), hash]),
    "status?": status,
    defects: list(text()),
    "face?": saved("review").properties.face,
    "reviewer?": text(),
    "checks?": ref("Checks"),
    "reason?": text("changed, inputs or earlier, or why it is unavailable in words."),
    "next?": text(),
  }),
  Verdicts: object({
    summary: list(text(), "One line for each item named."),
    items: list(ref("Verdict")),
    "waiting?": int("How many items of the review still wait for a verdict."),
    "next?": text(),
  }),
  Claim: object({
    owner: text(),
    pack: thing,
    "wholePack?": yes(),
    "models?": list(text()),
    "scenes?": list(text()),
    "modules?": list(text()),
    "note?": text(),
    until: time,
  }),
  Job: object({
    id: ref("JobId"),
    operation: text("Its command."),
    label: text("The model, scene or pack it works on, or how many of them."),
    owner: text(),
    state: oneOf("queued|running|done|failed|cancelled|interrupted"),
    createdAt: time,
    "startedAt?": time,
    "finishedAt?": time,
    "progress?": text(),
    "done?": int("Of total, for work that can be counted."),
    "total?": int(),
    "saved?": list(object({ id, name: text(), version: ref("Version") })),
    "error?": ref("Error"),
  }),
  Running: object(
    {
      job: ref("JobId"),
      state: oneOf("queued|running"),
      elapsed: int("Whole seconds."),
      "progress?": text(),
      "ahead?": int("How many go first."),
      next: text(),
    },
    "What a call answers whose job isn't done yet.",
  ),
  Settings: object({ reviewBy: oneOf("agent|person|off"), profile: ref("Profile") }),
  PolyhavenUse: saved("polyhaven"),
  Sky: object({
    id,
    name: text(),
    type: oneOf("hdr|exr"),
    ...pixels,
    bytes: int(),
    "sun?": saved("sky").properties.sun,
  }),
  Note: saved("note"),
  State: object({
    id,
    name: text(),
    "note?": text(),
    at: time,
    "by?": text("Who kept it, if an agent did."),
    "release?": text("The release that it was kept for."),
    models: int(),
  }),
};
