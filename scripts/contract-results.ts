/**
 * What each operation answers, for docs/contract/operations.json. An operation's code has no
 * schema of its result: these say it in its place, and tests/contract holds every answer to them.
 * A field a schema doesn't name is one the operation never sends.
 */
import { z } from "zod";
import { environmentSchema, terrainSchema, waterSchema } from "../src/shared/scene-environment.ts";
import { acceptanceSchema, faceFeatures } from "../src/shared/model-review.ts";
import { kindSchema } from "../src/shared/effects.ts";
import { projectPaletteSchema } from "../src/shared/project-palette.ts";
import { postprocessingSchema } from "../src/shared/scene-postprocessing.ts";
import { sceneLightSchema } from "../src/shared/scene-lights.ts";
import { particleEmitterSchema } from "../src/shared/scene-particles.ts";
import { remarkSchema } from "../src/shared/remarks.ts";
import { instanceColorSchema } from "../src/shared/instance-colors.ts";

export interface Answer {
  /** The result's fields. `job` means that of the call whose job it is. */
  result: z.ZodType | "job";
  /** Which pictures come with it. */
  images?: string;
  /** When the call worked and its answer is no, which is the command's exit code 8. */
  notPassed?: string;
  /** Rules on the input that its schema can't say. */
  rules?: string[];
}

const { array, boolean, enum: oneOf, literal, record, strictObject: object, string, union } = z;
const text = string();
const texts = array(text);
const number = z.number();
const whole = z.number().int();
const some = (description: string, schema: z.ZodType = text) => schema.describe(description);

const id = string()
  .regex(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
  .meta({ id: "Id", description: "A UUID in lower case." });
const time = string()
  .regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/)
  .meta({ id: "Time", description: "UTC, in ISO 8601 with milliseconds." });
const jobId = string()
  .regex(/^job-[0-9a-f]{12}$/)
  .meta({ id: "JobId" });
const reviewId = string()
  .regex(/^(review-[0-9a-f]{8}|fx-[0-9a-f-]{36})$/)
  .meta({ id: "ReviewId", description: "review-… for models, fx-… for effects." });
const version = string()
  .regex(/^[0-9a-f]{12}$/)
  .meta({ id: "ModuleVersion", description: "A hash of the module's code." });
const effectVersion = string()
  .regex(/^[0-9a-f]{16}$/)
  .meta({ id: "EffectVersion" });
const hex = string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .meta({ id: "Colour" });
const file = text.meta({ id: "File", description: "An absolute path on this computer." });
const packPath = text.meta({
  id: "PackPath",
  description: "A path inside the pack's folder, with forward slashes.",
});
const vector = array(number).length(3).meta({ id: "Vector" });
const box = object({ min: vector, max: vector }).meta({ id: "Bounds" });
const named = object({ id, name: text }).meta({ id: "Named" });
const status = oneOf(["planned", "in-progress", "ready"]);
const role = oneOf(["deliverable", "scene-support"]);

const budget = object({
  triangles: whole,
  source: oneOf(["model", "pack", "default"]),
}).meta({ id: "TriangleBudget" });

const provenance = object({
  author: text.optional(),
  license: text.optional(),
  sourceUrl: text.optional(),
}).meta({ id: "Provenance" });

const polyhaven = object({
  id: text,
  name: text,
  type: oneOf(["textures", "hdris", "models"]),
  url: text,
  authors: texts,
  license: literal("CC0-1.0"),
  resolution: text,
}).meta({ id: "PolyHavenUse" });

const checks = object({
  status: oneOf(["pass", "fail", "unavailable"]),
  errors: texts,
  notes: texts,
  passed: texts,
  reason: some("Why the checks couldn't run.").optional(),
  next: text.optional(),
}).meta({
  id: "Checks",
  description: "The automatic checks. fail makes a build's answer one that didn't pass.",
});

const clips = array(
  object({
    name: text,
    loop: boolean(),
    seconds: number,
    parts: texts,
    expressions: texts.optional(),
  }),
);
const geometryFields = {
  meshCount: whole,
  vertices: whole,
  triangles: whole,
  bounds: object({ min: array(number), max: array(number), size: array(number) }),
  materialCount: whole,
  imageCount: whole,
  meshesWithoutUV: whole,
  clips: clips.optional(),
  rigClips: array(
    object({ name: text, loop: boolean().nullable(), seconds: number, rig: text }),
  ).optional(),
  clipsNext: text.optional(),
  expressions: array(
    object({ name: text, meshes: texts, vertices: whole, reach: number }),
  ).optional(),
  expressionsNext: text.optional(),
  notes: some(
    "What is probably not meant, such as a part that hangs in the air.",
    texts,
  ).optional(),
  ideas: some("What would make the model better.", texts).optional(),
};
/** What a build says of its geometry. */
const geometry = object({
  ...geometryFields,
  printed: some("What the script printed, its last 4,000 characters.").optional(),
  fileBytes: whole,
  warnings: texts.optional(),
}).meta({ id: "Geometry", description: "Metres with Z up and the front at -Y." });
const report = object({
  coordinateSystem: text,
  ...geometryFields,
  warnings: texts,
  warningCount: whole,
  objects: array(
    object({
      name: text,
      vertices: whole,
      triangles: whole,
      polygons: whole,
      uvLayers: texts,
      materials: texts,
      scale: array(number),
      negativeScale: boolean(),
    }),
  ).optional(),
  objectsOmitted: text.optional(),
}).meta({ id: "GeometryReport" });

const validationFields = {
  status: oneOf(["ok", "issues", "incomplete", "failed"]),
  errors: whole.optional(),
  warnings: whole.optional(),
  infos: whole.optional(),
  hints: whole.optional(),
  truncated: boolean().optional(),
  issues: array(
    object({
      code: text,
      severity: whole,
      message: text,
      count: whole.optional(),
      in: texts.optional(),
    }),
  ).optional(),
  error: text.optional(),
};
const validation = object({ ...validationFields, guidance: text }).meta({
  id: "Validation",
  description:
    "What the glTF validator found. A failed validation has only status, error and guidance.",
});

const worldView = object({
  scene: text,
  shot: text,
  onScreen: some(
    "Width and height of the largest copy in pixels.",
    array(whole).length(2),
  ).optional(),
  center: some("Its middle, from the top left.", array(whole).length(2)).optional(),
  copies: some("Copies the scene holds; 0 when it stood there for the picture.", whole),
  notes: texts.optional(),
}).meta({ id: "WorldView" });

const buildFields = {
  modelId: id,
  revisionId: id,
  note: text,
  status,
  revisionCount: whole,
  modules: some("The version of each module it ran with.", record(text, version)).optional(),
  checks,
  geometry,
  validation: object(validationFields).optional(),
  previewError: some("The version is saved, and only its picture failed.").optional(),
  world: worldView.optional(),
  worldPicture: text.optional(),
  worldError: some("The version is saved, and only its picture in the world failed.").optional(),
  timingMs: object({
    flesh: whole,
    render: whole.optional(),
    checks: whole.optional(),
    world: whole.optional(),
  }),
};
const refined = {
  ...buildFields,
  parentRevisionId: id.optional(),
  editedRevisionId: id.optional(),
  scriptBase: oneOf(["empty", "parent"]).optional(),
};

const reference = object({
  id,
  name: text,
  note: text,
  path: packPath,
  createdAt: time,
  polyhaven: polyhaven.optional(),
});

const revision = object({
  id,
  parentRevisionId: id.optional(),
  path: packPath,
  scriptPath: packPath.optional(),
  scriptBase: oneOf(["empty", "parent"]).optional(),
  blendPath: packPath.optional(),
  voxPath: packPath.optional(),
  modules: some("The file of each module it ran with.", record(text, packPath)).optional(),
  paletteId: id.optional(),
  referenceIds: array(id).optional(),
  tripo: some("Kept for models from an older CatKit.", record(text, z.unknown())).optional(),
  polyhaven: array(polyhaven).optional(),
  source: oneOf(["sample", "import", "tripo", "meshy", "blender", "flesh"]),
  note: text,
  createdAt: time,
  jobId: jobId.optional(),
}).meta({ id: "Revision" });

const acceptance = acceptanceSchema.meta({
  id: "Acceptance",
  description: "As it was given, without its nulls and empty lists.",
});

const modelFields = {
  id,
  name: text,
  brief: text,
  tags: texts,
  status,
  references: array(reference),
  selectedRevisionId: id.nullable(),
  folder: text.optional(),
  role: role.optional(),
  collision: oneOf(["box", "convex", "trimesh", "none"]).optional(),
  provenance: provenance.optional(),
  triangleBudget: whole.optional(),
  acceptance: acceptance.optional(),
};
/** A model as the pack stores it. */
const model = object({ ...modelFields, revisions: array(revision) });

const colours = record(text, instanceColorSchema.meta({ id: "InstanceColour" }));
const attached = object({ to: id, spot: text, with: text.optional() });
const placed = {
  id,
  position: vector,
  rotation: some("Radians.", vector),
  scale: number,
  part: some("The part of a kit that stands here.").optional(),
  attached: some("What it hangs on: object, spot, and its own spot.", attached).optional(),
  hidden: boolean().optional(),
  colors: colours.optional(),
  groupId: id.optional(),
};
const sceneObject = object({ ...placed, modelId: id }).meta({ id: "SceneObject" });

const camera = object({
  position: vector,
  target: vector,
  projection: oneOf(["perspective", "orthographic"]),
  fov: number,
  viewHeight: number.optional(),
}).meta({ id: "Camera", description: "Metres with Y up; fov is vertical degrees." });

const shot = object({
  id: text,
  name: text,
  width: whole,
  height: whole,
  camera,
  filmSeconds: number.optional(),
});
const sceneEffect = object({
  set: text,
  effect: text,
  position: vector.optional(),
  attach: object({ to: text, spot: text }).optional(),
  size: whole.optional(),
  seed: whole.optional(),
  amount: whole.optional(),
  tint: text.optional(),
  wind: vector.optional(),
});
const sceneSettings = {
  background: oneOf(["cream", "sky", "slate"]),
  ground: oneOf(["plain", "grid", "none"]),
  lighting: oneOf(["studio", "warm", "dusk"]),
  environment: environmentSchema.meta({ id: "Environment" }).optional(),
  terrain: terrainSchema.meta({ id: "Terrain" }).optional(),
  water: waterSchema.meta({ id: "Water" }).optional(),
  particles: array(particleEmitterSchema.meta({ id: "ParticleEmitter" })).optional(),
  effects: array(sceneEffect).optional(),
  lights: array(sceneLightSchema.meta({ id: "SceneLight" })).optional(),
  postprocessing: postprocessingSchema.meta({ id: "Postprocessing" }).optional(),
  shots: array(shot).optional(),
  shotsOmitted: whole.optional(),
};
const fit = object({
  count: whole,
  issues: some("The first 12: spots left open, or tiles whose sides don't match.", texts),
}).meta({ id: "SceneFit" });
const countedGroup = object({ id, name: text, count: whole });

/** A view of a scene, as grounding, framing and capturing return it. */
const viewFields = {
  sceneId: id,
  camera,
  bounds: box.nullable().optional(),
  width: whole,
  height: whole,
  objectCount: whole.optional(),
  hiddenObjectCount: whole.optional(),
  selectedCount: whole.optional(),
};
const picture = some("What the quick picture leaves out of a capture.");

const film = {
  seconds: number,
  fps: whole,
  frames: whole,
  width: whole,
  height: whole,
  seam: object({
    changed: some("The share of pixels that change where a loop's end meets its start.", number),
    fades: boolean().optional(),
    cause: text.optional(),
  }).optional(),
  notes: texts.optional(),
  notesOmitted: whole.optional(),
};

const palette = projectPaletteSchema.meta({ id: "Palette" });
const colourStarts = array(
  object({
    character: text,
    main: hex,
    second: hex,
    dark: hex,
    light: hex,
    accent: hex,
    backdrop: hex,
  }).meta({ id: "ColourStart" }),
);

const note = object({ id, title: text, text, updatedAt: time }).meta({ id: "PackNote" });
const checkpoint = object({
  objective: text,
  completed: texts,
  next: texts,
  issues: texts,
  updatedAt: time,
}).meta({ id: "WorkCheckpoint" });

const jobState = oneOf(["queued", "running", "done", "failed", "cancelled", "interrupted"]);
const job = object({
  jobId,
  operation: text,
  label: some("The model, scene or pack it works on, or how many of them."),
  owner: text,
  state: jobState,
  at: some("When it ended, else when it started, else when it was asked for.", time),
  progress: text.optional(),
  saved: array(object({ modelId: id, revisionId: id })).optional(),
  error: some("Its code and message, such as `failed: …`.").optional(),
}).meta({ id: "Job" });

const claims = array(
  object({
    owner: text,
    pack: text,
    note: text.optional(),
    wholePack: literal(true).optional(),
    models: some("Names, the first 12.", texts).optional(),
    moreModels: whole.optional(),
    scenes: texts.optional(),
    modules: texts.optional(),
    until: time,
  }).meta({ id: "ClaimByOwner" }),
);

const importer = object({
  modelId: id,
  name: text,
  outdated: some("Built with an older version.", literal(true)).optional(),
  appended: some("Built before code was only added at the end.", literal(true)).optional(),
}).meta({ id: "Importer" });

const shownRemark = object({
  remarkId: id,
  pack: text,
  state: oneOf(["waiting", "answered", "done"]),
  at: time,
  text: some("Its first 300 characters."),
  about: some("The scene or model on screen.").optional(),
  marks: whole.optional(),
  picked: whole.optional(),
  answers: whole.optional(),
}).meta({ id: "RemarkInList" });

const face = object(Object.fromEntries(faceFeatures.map((key) => [key, text])));
const verdict = object({
  modelId: id,
  name: text,
  verdict: oneOf(["ready", "revise", "unavailable"]),
  revisionId: id.optional(),
  reason: some("Why it is unavailable.").optional(),
  status: oneOf(["ready", "in-progress"]).optional(),
  defects: texts,
  face: face.optional(),
  reviewer: text.optional(),
  next: text.optional(),
  superseded: some("Refused: the model changed since its pictures.", literal(true)).optional(),
  supersededBy: oneOf(["revision", "inputs"]).optional(),
  earlierRevision: literal(true).optional(),
  carriedOver: some("The last verdict on this version stands.", literal(true)).optional(),
  moved: vector.optional(),
  skipped: some("Reviews are off: only the checks ran.", literal(true)).optional(),
  unplayed: literal(true).optional(),
  unchecked: literal(true).optional(),
  incompleteFace: literal(true).optional(),
  checks: checks.optional(),
}).meta({ id: "Verdict" });

const settled = object({
  summary: some("One line for each model named.", texts),
  reviews: array(verdict),
  waiting: some("How many models of the review still wait for a verdict.", whole).optional(),
  next: text.optional(),
});

const problem = object({
  problem: text,
  models: some(
    "The first 12 it applies to.",
    array(object({ modelId: id, name: text })),
  ).optional(),
  moreModels: whole.optional(),
  fix: text.optional(),
});

const settings = object({ review: object({ by: oneOf(["agent", "person", "off"]) }) });

const takenOut = object({
  models: whole.optional(),
  scenes: whole.optional(),
  palettes: whole.optional(),
  references: whole.optional(),
  documents: whole.optional(),
  skies: whole.optional(),
  captures: whole.optional(),
  copiesInScenes: whole.optional(),
  names: some("The first 12.", texts),
});

const claim = object({
  kind: oneOf(["pack", "model", "scene", "module"]),
  id: some("The item's ID; a module's name."),
  packId: id,
  owner: text,
  note: text,
  expiresAt: time,
});

const downloaded = {
  id: text,
  name: text,
  url: text,
  authors: texts,
  license: literal("CC0-1.0"),
  resolution: text,
  downloadedAt: time,
  cached: some("Whether it was there already.", boolean()),
  source: text,
};

const effectRow = {
  mount: some("Where the effect belongs, in words.", text).optional(),
  loop: whole.optional(),
  seed: whole.optional(),
};
const emitter = {
  kind: text,
  at: whole,
  for: whole,
  every: whole,
  count: whole,
  offset: vector,
  area: vector,
  dir: vector,
  spread: whole,
  speed: array(whole).length(2),
  inherit: whole,
  space: oneOf(["world", "local"]),
};
const paged = { total: whole, offset: whole };

const failing = object({ modelId: id, name: text, why: texts, more: whole.optional() });

/** In the order of the operations. */
export const answers: Record<string, Answer> = {
  list_packs: {
    result: object({
      library: file,
      packs: some(
        "Newest first, at most 100.",
        array(
          object({
            packId: id,
            name: text,
            models: some("Its deliverables: scene support isn't counted.", whole),
            ready: some("Of those.", whole),
            planned: some("Of those.", whole),
            updatedAt: time,
          }),
        ),
      ),
      omitted: whole.optional(),
      unreadable: some(
        "Packs that can't be read, at most 10.",
        array(object({ packId: text, error: text, next: text.optional() })),
      ).optional(),
      moreUnreadable: whole.optional(),
    }),
  },
  create_pack: {
    result: object({
      packId: id,
      name: text,
      sceneId: some("The empty scene it starts with.", id),
      colourStarts: some("Only for a pack made without a style.", colourStarts).optional(),
      next: text,
    }),
    rules: ["name is one no pack has yet, in any case: else conflict."],
  },
  update_pack: {
    result: object({
      packId: id,
      name: text,
      style: some("Its first 300 characters."),
      noTextures: literal(true).optional(),
      license: text.nullable(),
      releaseFbx: literal(false).optional(),
      keepPartNames: literal(true).optional(),
      releaseNotes: text.nullable(),
      triangleBudget: whole.nullable(),
      showcaseScene: text.nullable(),
      world: object({ scene: text, shot: text, at: vector }).nullable(),
    }),
  },
  pack_notes: { result: object({ notes: array(note) }) },
  save_pack_note: {
    result: note,
    rules: ["With id it replaces that note. A pack holds 24."],
  },
  remove_pack_note: { result: object({ removed: id }) },
  delete_pack: {
    result: object({
      packId: id,
      name: text,
      file: some("The backup made first, which restore_pack takes.", file),
      warning: text.optional(),
    }),
    rules: ["confirm is the pack's exact name. A claim or a job on the pack refuses it."],
  },
  backup_pack: {
    result: object({
      file,
      bytes: whole,
      leftOut: some(
        "References, captures and films that the pack names and whose files are gone, in words.",
        texts,
      ).optional(),
    }),
    rules: ["to gets the ending .zip if it has none."],
  },
  restore_pack: {
    result: object({
      packId: id,
      name: text,
      leftOut: some("What the backup held that CatKit can't save, in words.", texts).optional(),
    }),
  },
  workspace_status: {
    result: object({
      packId: id,
      name: text,
      models: object({ total: whole, planned: whole, inProgress: whole, ready: whole }),
      jobs: some("The last 5.", array(job)),
      claims,
      outdatedModules: array(object({ module: text, models: whole, names: texts })),
      moreOutdatedModules: whole.optional(),
      outdatedNext: text.optional(),
      openReviews: array(
        object({ reviewId, by: oneOf(["agent", "person"]), models: whole, createdAt: time }),
      ),
      release: object({
        version: text,
        blockers: some(
          "The first 10; models says how many, when more than one.",
          array(object({ problem: text, models: whole.optional() })),
        ),
        next: text.optional(),
      }),
    }),
  },
  claim: {
    result: object({ claims: some("The ones taken or renewed.", array(claim)) }),
    rules: [
      "Without models, scenes and modules it claims the whole pack.",
      "The owner must have a name of its own: shell is refused.",
    ],
  },
  release_claims: {
    result: object({ released: whole }),
    rules: [
      "Without packId it ends all of the owner's claims, and takes no models, scenes or modules.",
    ],
  },
  list_claims: { result: object({ claims }) },
  save_effects: {
    result: object({
      set: text,
      version: effectVersion,
      previous: some("The version it replaced.", effectVersion).optional(),
      effects: whole,
      kinds: whole,
    }),
    rules: [
      "A kind an effect or another kind names must exist, and kinds must not make each other in a circle.",
      "An emitter ends within its effect's loop. A ribbon's count is 1, and nothing becomes a ribbon.",
      "restore takes no rows with it.",
    ],
  },
  preview_effects: {
    result: object({
      set: text,
      previews: some(
        "Each effect on dark, then on light.",
        array(
          object({
            effect: text,
            light: boolean(),
            packedBytes: whole,
            peak: record(text, number),
            coverage: number,
            warnings: texts,
            ticks: array(number),
            distance: number,
            clip: some("A WebM.", file),
          }),
        ),
      ),
    }),
    images: "a strip of frames for each preview",
    rules: ["Each effect once."],
  },
  read_effects: {
    result: union([
      object({
        ...paged,
        version: effectVersion.optional(),
        ...effectRow,
        review: object({ verdict: oneOf(["ready", "revise"]), defects: texts }).optional(),
        rows: array(
          object({
            set: text,
            version: effectVersion,
            effect: text,
            emitters: whole,
            ...effectRow,
            ...kindSchema.shape,
            ...emitter,
            position: vector,
            attach: object({ to: text, spot: text }),
            size: whole,
            amount: whole,
            tint: text,
            wind: union([whole, vector]),
          }).partial(),
        ),
      }),
    ]).describe(
      "20 rows a page. Without set: the sets. With set: its effects, then its kinds. With effect: its emitters. With sceneId: the effects placed there.",
    ),
  },
  pack_context: {
    result: object({
      id,
      name: text,
      styleNotes: text,
      styleNotesTruncated: boolean(),
      colourStarts: colourStarts.optional(),
      triangleBudget: budget,
      noTextures: literal(true).optional(),
      palettes: array(named),
      model: some(
        "Only with modelId.",
        object({
          ...modelFields,
          revisionCount: whole,
          revisions: some("The last 5 and the selected one.", array(revision)),
          revisionsOmitted: whole.optional(),
          effectiveTriangleBudget: budget,
          sourceScripts: some(
            "The scripts the selected version comes from, oldest first.",
            array(
              object({
                revisionId: id,
                note: text,
                base: oneOf(["empty", "parent"]).optional(),
                script: text,
              }),
            ),
          ),
        }),
      ).optional(),
      scene: some(
        "Only with sceneId. Past 80 objects it counts them by model and group.",
        object({
          id,
          name: text,
          ...sceneSettings,
          camera: vector,
          cameraTarget: vector.optional(),
          cameraProjection: oneOf(["perspective", "orthographic"]).optional(),
          cameraFov: number.optional(),
          cameraViewHeight: number.optional(),
          objects: array(sceneObject).optional(),
          groups: array(object({ id, name: text, count: whole.optional() })).optional(),
          groupsOmitted: whole.optional(),
          objectCount: whole.optional(),
          objectsByModel: array(
            object({ modelId: id, name: text.nullable(), count: whole }),
          ).optional(),
          modelsOmitted: whole.optional(),
          objectsNote: text.optional(),
        }),
      ).optional(),
      module: some(
        "Only with module.",
        object({ name: text, version, code: text, importedBy: array(importer) }),
      ).optional(),
      workCheckpoint: checkpoint.optional(),
      userProfile: object({
        name: text.optional(),
        website: text.optional(),
        license: text.optional(),
        about: text.optional(),
      }).optional(),
      referenceCount: whole.optional(),
      references: array(object({ id, name: text, note: text, path: packPath })).optional(),
      referencesOmitted: whole.optional(),
      documentCount: whole.optional(),
      documents: array(
        object({ id, name: text, note: text, kind: oneOf(["markdown", "pdf"]), pageCount: whole }),
      ).optional(),
      documentsOmitted: whole.optional(),
      modelCount: whole.optional(),
      models: some(
        "Unfinished ones first, then the last changed; at most 80.",
        array(
          object({
            id,
            name: text,
            status,
            folder: text.optional(),
            role: literal("scene-support").optional(),
            brief: some("Its first 120 characters, until it is ready.").optional(),
            triangleBudget: whole.optional(),
          }),
        ),
      ).optional(),
      modelsOmitted: whole.optional(),
      sceneCount: whole.optional(),
      scenes: array(object({ id, name: text, objectCount: whole })).optional(),
      scenesOmitted: whole.optional(),
      world: object({ sceneId: id, shot: text, at: vector }).optional(),
      omittedNote: text.optional(),
      effectSetCount: whole.optional(),
      effectSets: array(object({ name: text, count: whole })).optional(),
      modules: array(
        object({
          name: text,
          summary: text,
          importers: whole,
          outdated: whole.optional(),
          importedBy: some("The first 3 outdated ones.", array(importer)).optional(),
          copiedFrom: text.optional(),
        }),
      ).optional(),
      modulesOmitted: whole.optional(),
      captureCount: whole.optional(),
      recentCaptures: some("The last 12.", array(packPath)).optional(),
    }).describe(
      "The pack's index, or with modelId, sceneId or module that item alone, after the fields up to palettes.",
    ),
  },
  list_models: {
    result: object({
      count: whole,
      models: some(
        "By folder, then name; only for 100 or fewer.",
        array(object({ id, name: text, folder: text.optional(), status })),
      ).optional(),
      folders: some(
        "Past 100 models: their names by status in each folder.",
        array(
          object({
            folder: text,
            planned: texts.optional(),
            "in-progress": texts.optional(),
            ready: texts.optional(),
          }),
        ),
      ).optional(),
      note: text.optional(),
      omitted: some("Past 500.", whole).optional(),
      omittedNote: text.optional(),
    }),
  },
  plan_models: {
    result: object({
      planned: array(
        object({
          id,
          name: text,
          folder: text.optional(),
          exportsAs: some("The file name it gets, when its name has no usable letters.").optional(),
        }),
      ),
    }),
  },
  plan_model: {
    result: model.extend({
      exportsAs: text.optional(),
      effectiveTriangleBudget: budget,
    }),
  },
  create_model: {
    result: object(buildFields),
    images: "the preview, then the pack's world if it has one",
    notPassed: "the version is saved and fails its automatic checks",
    rules: ["The model has no version yet."],
  },
  refine_model: {
    result: object(refined),
    images: "as for create_model",
    notPassed: "the version is saved and fails its automatic checks",
    rules: [
      "One of edits and code. rebuild goes with code.",
      "edits: [] reruns the script, and is refused when no module it imports has changed.",
      "With rebuild and code, and without expectedSelectedRevisionId, a model without a version gets its first.",
    ],
  },
  inspect_model: {
    result: object({
      modelId: id,
      revisionId: id,
      view: text,
      node: text.optional(),
      clip: text.optional(),
      seconds: number.optional(),
      validation: validation.optional(),
      report: report.optional(),
      reviewLayout: some(
        "Only for review: where each view is in the sheet.",
        object({
          coordinateOrigin: literal("top-left"),
          imageSize: object({ width: whole, height: whole }),
          panels: array(
            object({
              view: text,
              x: whole,
              y: whole,
              width: whole,
              height: whole,
              purpose: text.optional(),
            }),
          ),
          thumbnail: object({
            sourceView: text,
            x: whole,
            y: whole,
            width: whole,
            height: whole,
            purpose: text,
          }),
          groundPlane: text,
        }),
      ).optional(),
      contactLayout: some(
        "Only for contacts, portrait and expressions.",
        object({
          coordinateOrigin: literal("top-left"),
          imageSize: object({ width: whole, height: whole }),
          panels: array(
            object({
              x: whole,
              y: whole,
              width: whole,
              height: whole,
              kind: text,
              parts: texts,
              location: vector.optional(),
              camera: vector.optional(),
              finding: text.optional(),
              gap: number.optional(),
            }),
          ),
        }),
      ).optional(),
      contactReview: text.optional(),
      world: worldView.optional(),
      verification: text.optional(),
      timingMs: object({ render: whole }).optional(),
      file: some("Where to put the picture, when to was given.", file).optional(),
    }).describe("The view world has only modelId, revisionId, view and world."),
    images: "one",
    rules: [
      "seconds goes with clip. node and clip don't go with the views world, contacts and expressions.",
    ],
  },
  inspect_game_camera: {
    result: object({
      width: whole,
      height: whole,
      fov: number,
      distances: array(number),
      rows: array(object({ modelId: id, name: text, revisionId: id })),
      file: file.optional(),
    }),
    images: "one sheet: a row for each model, a column for each distance",
    rules: ["The sheet is at most 4096 pixels a side and 4,194,304 in all."],
  },
  query_model: {
    result: object({
      modelId: id,
      revisionId: id,
      printed: text,
      geometry: report,
      timingMs: object({ flesh: whole }),
    }),
  },
  model_complexity: {
    result: object({
      modelId: id,
      modelName: text,
      revisionId: id,
      version: some("Its place among the model's versions, from 1.", whole),
      triangles: whole,
      exportedVertices: whole,
      primitivePasses: whole,
      meshInstances: whole,
      uniqueMaterials: whole,
      untexturedMaterials: whole,
      paintedMaterials: whole,
      cutoutMaterials: whole,
      tilingMaterials: whole,
      colorTextures: whole,
      images: whole,
      embeddedImageBytes: whole,
      fileBytes: whole,
      dimensions: some("Metres with Y up.", vector).optional(),
      bounds: box.optional(),
      warnings: texts,
      triangleBudget: object({
        triangles: whole,
        source: oneOf(["model", "pack", "default"]),
        over: boolean(),
        text,
      }),
      heaviestParts: array(object({ name: text, triangles: whole, vertices: whole })),
      totalParts: whole,
      comparison: object({
        revisionId: id,
        version: whole,
        triangles: whole,
        triangleDelta: whole,
        exportedVertices: whole,
        vertexDelta: whole,
        materialDelta: whole,
        imageBytesDelta: whole,
        fileBytesDelta: whole,
      }).optional(),
      comparisonError: text.optional(),
      interpretation: text,
    }),
  },
  read_textures: {
    result: object({
      textures: array(
        object({
          name: text,
          uses: texts,
          width: whole.optional(),
          height: whole.optional(),
          fileBytes: whole,
          file: file.optional(),
        }),
      ),
      more: some("Names of those past 8.", texts).optional(),
      unsupportedImages: whole.optional(),
    }),
    images: "each texture",
  },
  edit_model: {
    result: object({
      modelId: id,
      name: text,
      status,
      selectedRevisionId: id.nullable(),
      versions: whole,
      brief: text.optional(),
      folder: text.optional(),
      role: role.optional(),
      collision: text.optional(),
      provenance: provenance.optional(),
      tags: texts.optional(),
      triangleBudget: whole.optional(),
      acceptance: acceptance.optional(),
    }).describe("The fields after versions are those that were sent, as they are now, if set."),
    rules: ["status ready is refused: only a review makes a model ready."],
  },
  edit_models: {
    result: object({
      edited: whole,
      folders: some('How many models each folder holds now; the root is "".', record(text, whole)),
    }),
  },
  import_from_pack: {
    result: object({
      from: object({ packId: id, name: text }),
      modules: array(object({ name: text, version, copiedFrom: text })),
      palettes: array(object({ id, name: text, copiedFrom: text })),
      models: array(object({ modelId: id, name: text, revisionId: id, copiedFrom: text })),
      alreadyHere: some("What was asked for and is there, such as `module parts`.", texts),
      next: text.optional(),
    }),
    rules: ["At least one of modules, paletteIds and modelIds."],
  },
  add_sample_model: { result: model },
  pack_module: {
    result: object({
      name: text,
      version: version.optional(),
      created: boolean().optional(),
      summary: some("The comment the code starts with.").optional(),
      lines: whole.optional(),
      removed: literal(true).optional(),
      importedBy: some("At most 20, outdated ones first.", array(importer)).optional(),
      importers: object({
        total: whole,
        outdated: whole,
        appended: whole,
        shown: whole,
      }).optional(),
      allImporters: text.optional(),
      next: text.optional(),
    }),
    rules: [
      "One of code, edits and remove. edits needs a module that exists.",
      "The code is compiled with the modules it imports, and not run. A mistake there is bad_input, in a build's words, and nothing is saved.",
    ],
  },
  project_palette: { result: object({ palettes: array(palette) }) },
  manage_playground_scene: {
    result: object({ sceneId: id, sceneName: text, scenes: array(named) }),
    rules: ["sceneId is needed to duplicate or rename. A scene's name is its own in the pack."],
  },
  arrange_playground: {
    result: object({
      sceneId: id,
      fit,
      objectCount: whole,
      createdCount: some("Instead of createdObjectIds, for many parts of kits.", whole).optional(),
      createdObjectIds: array(id).optional(),
      createdObjects: array(sceneObject).optional(),
      createdObjectsOmitted: text.optional(),
      hdri: environmentSchema.shape.hdri.unwrap().optional(),
      sun: object({
        sunAzimuth: number.optional(),
        sunElevation: number.optional(),
        sunColor: hex.optional(),
        sunIntensity: number.optional(),
      }).optional(),
      createdGroupIds: array(id).optional(),
      groups: some("Those the call made or changed.", array(countedGroup)).optional(),
    }),
    rules: ["One call adds at most 1,000 objects. Everything in it is saved, or nothing."],
  },
  playground_context: {
    result: object({
      sceneId: id,
      name: text,
      camera,
      bounds: box.nullable(),
      objectCount: whole,
      picture,
      fit: some("Only when something doesn't fit.", fit).optional(),
      objects: array(
        object({
          ...placed,
          model: text.optional(),
          bounds: box.nullable().optional(),
          groundHeight: number.optional(),
        }),
      ).optional(),
      objectsOmitted: whole.optional(),
      objectsByModel: array(
        object({
          modelId: id,
          name: text.nullable(),
          count: whole,
          bounds: box.nullable().optional(),
        }),
      ).optional(),
      modelsOmitted: whole.optional(),
      groups: array(object({ id, name: text, count: whole.optional() })).optional(),
      groupsOmitted: whole.optional(),
      scene: some("With include: scene.", object(sceneSettings)).optional(),
      modelColors: some(
        "With include: modelColors. Each listed model's colours by slot.",
        record(text, record(text, text)),
      ).optional(),
      hdris: some(
        "With include: hdris.",
        array(
          object({
            path: packPath,
            name: text,
            size: text,
            megabytes: whole,
            sun: object({
              azimuth: number,
              elevation: number,
              color: text,
              intensity: number,
            }).nullable(),
            provenance: provenance.optional(),
          }),
        ),
      ).optional(),
    }),
    images: "one, a quick look",
  },
  ground_playground: {
    result: object({ ...viewFields, picture }),
    images: "one, a quick look",
    rules: ["Each object once."],
  },
  set_playground_camera: {
    result: object({
      ...viewFields,
      camera: camera.optional(),
      width: whole.optional(),
      height: whole.optional(),
      picture: picture.optional(),
      shot: some(
        "With shot, instead of the view's own fields.",
        object({ name: text, width: whole, height: whole, camera }),
      ).optional(),
      world: object({ at: vector }).optional(),
      film: object(film).optional(),
      removed: some("The shot taken out.").optional(),
      note: text.optional(),
      next: text.optional(),
    }),
    images: "one, a quick look; a film's sheet of eight frames; none for a removed shot",
    rules: [
      "Something to change besides packId and sceneId.",
      "frameAll or frameObjectIds, not both. position doesn't go with them, nor with view.",
      "position differs from target. Each framed object once.",
      "focusObjectId doesn't go with shot. shot.remove goes alone.",
      "A shot with a film is at most 1920 by 1080.",
    ],
  },
  capture_playground: {
    result: object({
      ...viewFields,
      sceneId: id.optional(),
      camera: camera.optional(),
      shot: text.optional(),
      path: some("The capture in the pack.", packPath).optional(),
      film: some(
        "With format webm or gif.",
        object({ shot: text, path: packPath, file, megabytes: number }),
      ).optional(),
      seconds: number.optional(),
      fps: whole.optional(),
      frames: whole.optional(),
      seam: film.seam,
      notes: texts.optional(),
      notesOmitted: whole.optional(),
      file: file.optional(),
    }),
    images: "the picture; a film's sheet of eight frames",
    rules: ["webm and gif need a shot that has a film, at most 1920 by 1080."],
  },
  play_model_clips: {
    result: object({
      packId: id,
      modelId: id,
      revisionId: id,
      clips: array(
        object({
          name: text,
          seconds: number,
          loop: boolean(),
          tracks: whole,
          unboundTracks: texts,
          move: number,
          turn: number,
          lowest: number,
          expression: number.optional(),
          loopGap: object({ move: number, turn: number }).optional(),
          rootTravel: number.optional(),
          defects: texts,
        }),
      ),
      framesPerClip: whole,
      views: texts,
      frameSize: whole,
      width: whole,
      height: whole,
      file: file.optional(),
    }),
    images: "one sheet: a row of frames for each clip and view",
  },
  read_capture: {
    result: object({ packId: id, path: packPath, file: file.optional() }),
    images: "the capture",
  },
  save_as_reference: {
    result: object({ referenceId: id, path: packPath, name: text, modelId: id.nullable() }),
  },
  read_reference_image: {
    result: object({
      referenceId: id,
      name: text,
      note: text,
      scope: some("pack, or `model: ` and its name."),
    }),
    images: "the reference",
  },
  read_document: {
    result: object({
      documentId: id,
      name: text,
      kind: oneOf(["markdown", "pdf"]),
      note: text,
      pageCount: whole,
      pages: array(object({ page: whole, text })).optional(),
      nextPage: whole.optional(),
      hint: text.optional(),
      query: text.optional(),
      matchCount: whole.optional(),
      matches: some("The first 20.", array(object({ page: whole, snippet: text }))).optional(),
      page: some("With view.", whole).optional(),
      text: some("With view.").optional(),
    }),
    images: "the page, with view",
    rules: ["view takes a PDF."],
  },
  read_asset_study: { result: object({ topic: text, guide: text }), images: "one sheet" },
  search_reference_library: {
    result: object({
      total: whole.optional(),
      packs: array(record(text, z.unknown())).optional(),
      results: array(record(text, z.unknown())).optional(),
    }),
    rules: ["missing while the library isn't installed."],
  },
  save_work_checkpoint: { result: checkpoint },
  polyhaven_search: {
    result: object({
      total: whole,
      results: array(
        object({
          id: text,
          type: oneOf(["textures", "hdris", "models"]),
          name: text,
          url: text,
          category: text,
          tags: texts,
          authors: texts,
          sizeMeters: array(number).length(2).optional(),
          maxResolution: array(number).length(2).optional(),
          polycount: whole.optional(),
          dimensionsMeters: vector.optional(),
          thumbnailUrl: text,
          license: literal("CC0-1.0"),
          source: text,
        }),
      ),
      previewOrder: texts,
      next: text,
    }),
    images: "a thumbnail for each ID in previewOrder",
  },
  polyhaven_download: {
    result: object({
      ...downloaded,
      type: oneOf(["textures", "hdris", "models"]),
      folder: file.optional(),
      sizeMeters: array(number).length(2).nullable().optional(),
      maps: some("Each map's file name in folder.", record(text, text)).optional(),
      normalFormat: oneOf(["gl", "dx"]).optional(),
      path: some("The .hdr, .exr or .gltf.", file).optional(),
      format: oneOf(["hdr", "exr"]).optional(),
      files: texts.optional(),
      bytes: whole.optional(),
      category: text.optional(),
      tags: texts.optional(),
      polycount: whole.nullable().optional(),
      next: text.optional(),
    }),
  },
  polyhaven_import_model: {
    result: object({
      modelId: id,
      revisionId: id,
      name: text,
      status,
      revisionCount: whole,
      cached: boolean(),
      polyhaven: array(polyhaven),
      missingTextures: texts.optional(),
      exported: record(text, z.unknown()).describe(
        "model_complexity's counts of the file, with coordinateSystem, totalParts and warningCount; or error.",
      ),
      validation,
      checks,
      verification: text,
      source: text,
    }),
    images: "the preview",
    notPassed: "the version is saved and fails its automatic checks",
  },
  build_models: {
    result: object({
      built: whole,
      failed: whole,
      checksFailed: whole.optional(),
      models: array(
        object({
          number: some("Its number on the sheets.", whole),
          modelId: id,
          name: text,
          revisionId: id.optional(),
          triangles: whole.optional(),
          size: some("Width, depth and height in metres.", vector).optional(),
          checks: oneOf(["pass", "fail", "unavailable"]).optional(),
          errors: texts.optional(),
          reason: text.optional(),
          previewError: text.optional(),
          onScreen: some("With world; null when out of the shot.", array(whole).length(2))
            .nullable()
            .optional(),
          worldNotes: texts.optional(),
          worldError: text.optional(),
          printed: text.optional(),
          error: some(
            "Instead of the rest, for one that saved nothing.",
            object({ code: text, message: text, next: text.optional() }),
          ).optional(),
        }),
      ),
      sheets: some("What each picture shows.", texts).optional(),
      note: text.optional(),
      next: text.optional(),
    }),
    images: "numbered sheets of 12 previews, or of 6 pictures in the world",
    notPassed: "one failed, or fails its checks",
    rules: ["One of models and module. only goes with module. Each model once."],
  },
  import_models: {
    result: object({
      modelId: id.optional(),
      revisionId: id.optional(),
      name: text.optional(),
      triangles: whole.optional(),
      materials: whole.optional(),
      size: vector.optional(),
      checks: checks.optional(),
      previewError: text.optional(),
      models: some(
        "For several files, instead of the rest.",
        array(
          object({
            file: some("As it was given."),
            modelId: id.optional(),
            revisionId: id.optional(),
            name: text.optional(),
            error: text.optional(),
          }),
        ),
      ).optional(),
    }),
    images: "the preview of a single file",
    notPassed: "a file couldn't be imported, or the one file fails its checks",
    rules: ["modelId and name go with one file."],
  },
  export_models: {
    result: object({
      files: array(
        object({
          model: text,
          file: file.optional(),
          clip: text.optional(),
          releaseBytes: whole.optional(),
          releaseError: text.optional(),
          leftOut: some("What FBX can't hold.", texts).optional(),
          error: text.optional(),
        }),
      ),
    }),
    notPassed: "a model couldn't be written",
    rules: ["for: unreal goes with format: fbx."],
  },
  add_references: {
    result: object({ references: array(object({ referenceId: id, name: text })) }),
  },
  list_remarks: {
    result: object({
      total: whole,
      remarks: some("Oldest first, 30 a page.", array(shownRemark)),
      nextPage: whole.optional(),
    }),
  },
  wait_for_remark: { result: object({ remarks: array(shownRemark) }) },
  read_remark: {
    result: object({
      remarkId: id,
      createdAt: time,
      updatedAt: time,
      state: oneOf(["waiting", "answered", "done"]),
      text,
      view: remarkSchema.shape.view,
      marks: some(
        "Positions are percentages of the picture, from its top left.",
        remarkSchema.shape.marks,
      ),
      picks: some("What was selected.", remarkSchema.shape.picks),
      answers: array(object({ at: time, by: text, text })),
      positions: text.optional(),
      next: text,
    }),
    images: "the marked picture, if it has one",
  },
  answer_remark: { result: object({ remarkId: id, state: oneOf(["answered", "done"]) }) },
  remove_from_pack: {
    result: object({ removed: takenOut, undo: some("The call that puts it back.") }),
    rules: ["At least one item. One scene must stay."],
  },
  restore_removed: { result: object({ restored: takenOut, removalsLeft: whole }) },
  edit_reference: {
    result: object({
      referenceId: id.optional(),
      documentId: id.optional(),
      name: text.optional(),
      note: text.optional(),
    }),
    rules: ["One of referenceId and documentId, and a new name or note."],
  },
  edit_capture: {
    result: object({ capture: packPath, name: text, cover: boolean() }),
    rules: ["A new name, or cover."],
  },
  review: {
    result: object({
      reviewId: reviewId.optional(),
      next: text.optional(),
      answer: some("The submit_review call, with places for the verdicts.").optional(),
      rubric: text.optional(),
      scope: text.optional(),
      models: array(
        object({
          number: whole,
          modelId: id,
          name: text,
          brief: text,
          triangles: whole,
          materials: whole,
          size: vector,
          closeUps: texts.optional(),
          closeUpsOf: text.optional(),
          lastFindings: texts.optional(),
          measuredDefects: texts.optional(),
          needsFace: literal(true).optional(),
          stills: text.optional(),
          views: array(oneOf(["review", "contacts", "expressions", "portrait", "playback"])),
        }),
      ).optional(),
      shown: some("What each picture shows.", texts).optional(),
      notShown: array(object({ view: text, models: texts.optional(), call: text })).optional(),
      larger: text.optional(),
      settled: some(
        "Models that need no verdict, or can't have one yet.",
        array(verdict),
      ).optional(),
      set: text.optional(),
      version: effectVersion.optional(),
      previews: some("For effects, as preview_effects has them.", array(z.unknown())).optional(),
    }),
    images: "a sheet of the models, then the closer views, at most six, and 6 MB in all",
    notPassed: "a model was settled without being ready",
    rules: ["models, or set and effects together.", "An effect review is by an agent."],
  },
  submit_review: {
    result: union([settled, object({ set: text, version: effectVersion, reviewed: whole })]),
    notPassed: "a verdict isn't ready, or was refused",
    rules: [
      "A review for a person is refused with needs_person.",
      "The verdicts of an effect review name each of its effects once, with defects for revise alone.",
    ],
  },
  review_view: {
    result: object({
      view: text,
      shown: some("The model on each picture.", texts),
      without: some("Models that have no such picture.", texts).optional(),
      notShown: texts.optional(),
      next: text.optional(),
    }),
    images: "one for each model shown, at most six",
  },
  list_reviews: {
    result: object({
      reviews: array(
        object({
          reviewId,
          by: oneOf(["agent", "person"]),
          owner: text,
          createdAt: time,
          packId: id,
          models: texts,
        }),
      ),
    }),
  },
  approve_review: {
    result: settled,
    notPassed: "with defects, or when a verdict was refused",
  },
  prepare_release: {
    result: object({
      ready: boolean(),
      version: some("The next one."),
      lastRelease: object({ version: text, createdAt: time, replace: text }).optional(),
      models: some("The deliverables.", whole),
      readyModels: whole,
      blockers: array(problem),
      warnings: array(problem),
      moreWarnings: whole.optional(),
      license: text.nullable(),
      releaseFbx: literal(false).optional(),
      releaseNotes: text.nullable(),
      showcaseScene: object({ sceneId: id, name: text, files: texts }).nullable(),
      collision: object({
        changes: array(object({ modelId: id, name: text, before: text, after: text })).optional(),
        moreChanges: whole.optional(),
        shapes: array(object({ shape: text, models: texts, moreModels: whole.optional() })),
        moreShapes: whole.optional(),
        report: file.optional(),
        change: text,
      }),
      godot: union([
        text,
        object({
          checkedAt: time,
          checked: whole,
          failed: whole,
          failing: array(failing),
          alsoFailing: texts.optional(),
          moreFailing: whole.optional(),
          report: file.optional(),
          reportHolds: text.optional(),
          fix: text.optional(),
          changedSince: whole,
        }),
      ]),
      next: text,
    }),
    notPassed: "something blocks the release",
  },
  build_release: {
    result: object({
      file,
      version: text,
      wip: boolean(),
      models: whole,
      partial: literal(true).optional(),
      leftOut: whole.optional(),
      files: whole,
      bytes: whole,
      timingsMs: object({ showcase: whole, fbx: whole, previews: whole, packing: whole }),
      fbx: object({ made: whole, reused: whole, omitted: whole.optional() }),
    }),
    rules: [
      "models and folder go with wip.",
      "version is numbers with dots.",
      "A release that something blocks is refused with checks_failed.",
    ],
  },
  get_job: {
    result: "job",
    images: "those of the job's call",
    notPassed: "the job's answer didn't",
  },
  job_state: {
    result: "job",
    images: "those of the job's call",
    notPassed: "the job's answer didn't",
  },
  list_jobs: {
    result: object({
      total: whole,
      jobs: some("Newest first, 30 a page.", array(job)),
      nextPage: whole.optional(),
    }),
  },
  cancel_job: { result: job },
  settings: { result: settings },
  change_setting: { result: settings },
};
