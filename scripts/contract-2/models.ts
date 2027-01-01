import type { Operation } from "./operation.ts";
import { budget, edits, editsExample, provenance } from "./packs.ts";
import {
  bool,
  file,
  from,
  id,
  int,
  list,
  moduleName,
  named,
  number,
  object,
  oneOf,
  orNull,
  page,
  place,
  ref,
  size,
  status,
  text,
  time,
  version,
  writes,
  writesPicture,
  yes,
} from "./shapes.ts";

const model = named();
const name = text({ minLength: 1 });
const folder = text({ maxLength: 240 }, "Such as Props/Market.");
const role = oneOf("deliverable|scene-support", "Scene support is left out of releases.");
const code = { minLength: 1, maxLength: 80000 };
const palette = (otherwise: string) =>
  named(`The palette for \`import { palette } from "pack"\`; ${otherwise} if left out.`);
const references = list(
  named(),
  { maxItems: 4 },
  'Images for `import { references } from "pack"`, PNG or JPEG.',
);
const pictures = {
  "preview?": bool({ default: true }, "False skips the picture; the checks still run."),
  "world?": bool("False skips the second picture, in the pack's world."),
  "save?": bool({ default: true }, "False builds, checks and draws, and saves nothing."),
};
const acceptance = (about: string) => ref("Acceptance", about);
const acceptanceExample = {
  size: { width: 0.6, depth: 0.6, height: 0.5 },
  requiredParts: ["Lid"],
};
const acceptanceRule = "An empty list or object in acceptance counts as left out.";
const modelVersion = { id, name: text(), version: ref("Version") };
const counts = {
  triangles: int(),
  vertices: int(),
  draws: int(),
  materials: int(),
  textures: int(),
  imageBytes: int(),
  fileBytes: int(),
};
const buildPictures =
  "of one model the preview, then the pack's world if it has one; of several, numbered sheets of 12 previews, or of 6 pictures in the world";
const buildNotPassed = "a model failed, or was saved and fails its automatic checks";
const pixels = { x: int(), y: int(), width: int(), height: int() };

export const models: Operation[] = [
  {
    command: "model list",
    kind: "read",
    summary: "List a pack's models with folder and status",
    description:
      "List models with folder and status, by folder, filtered by folder, status or words. model_show has their details.",
    input: {
      "query?": text({ maxLength: 80 }, "Part of a name, tag or folder."),
      "folder?": text({ maxLength: 240 }),
      "status?": status,
      ...from,
    },
    result: page(ref("Model")),
  },
  {
    command: "model show",
    kind: "read",
    words: ["models"],
    summary: "Read models in full, and one with the scripts that built it",
    description:
      "Read up to 20 models in full: brief, acceptance, references, reviews. One model alone comes with the scripts that built it, which edits must quote exactly.",
    input: {
      models: list(model, { minItems: 1, maxItems: 20 }),
      "history?": bool("List the versions of one model, newest first."),
      "from?": int({ default: 0, minimum: 0 }, "The first version's place, with history."),
    },
    rules: ["history goes with one model, and from with history."],
    result: object({
      items: list(
        object({
          id,
          name: text(),
          brief: text(),
          tags: list(text()),
          status,
          "folder?": text(),
          "role?": oneOf("scene-support"),
          "collision?": oneOf("box|convex|trimesh|none"),
          "provenance?": ref("Provenance"),
          triangleBudget: ref("Budget"),
          "acceptance?": ref("Acceptance"),
          references: list(ref("Named")),
          "current?": ref("Version"),
          versions: int(),
          "geometry?": ref("Geometry"),
          reviews: list(
            object({
              mode: oneOf("ready|blockout"),
              version: ref("Version"),
              verdict: oneOf("ready|revise"),
              defects: list(text()),
              reviewer: text(),
              at: time,
            }),
            "The last 4, oldest first.",
          ),
          "script?": object(
            {
              version: ref("Version"),
              base: oneOf("empty|parent"),
              type: oneOf("ts|py"),
              code: text(),
              "over?": list(
                object({ version: ref("Version"), code: text() }),
                "The scripts it builds on, oldest first.",
              ),
            },
            "The current version's, for one model.",
          ),
          "history?": page(
            object({
              id,
              number: int(),
              note: text(),
              source: oneOf("flesh|import|sample|blender|tripo|meshy"),
              createdAt: time,
              "ready?": yes(),
              "parent?": int("The number of the version it was made from."),
            }),
            "Newest first.",
          ),
        }),
      ),
    }),
  },
  {
    command: "model plan",
    kind: "write",
    items: "models",
    words: ["name"],
    changes: "adds",
    summary: "Add planned models with briefs, up to 100 at a time",
    description:
      "Add up to 100 planned models, each with a brief a reviewer can later hold it to. Builds nothing. All or none are added.",
    input: {
      models: list(
        object({
          name,
          "brief?": text(),
          "folder?": folder,
          "tags?": list(text()),
          "role?": role,
          "triangleBudget?": budget("Only if it differs from the pack's."),
          "acceptance?": acceptance(
            "What every build is checked against, in a script's metres and axes: width is along X, height along Y, depth along Z.",
          ),
        }),
        { minItems: 1, maxItems: 100 },
      ),
    },
    rules: [acceptanceRule],
    examples: {
      models: [
        {
          name: "Crate",
          brief: "A wooden crate, 0.6 m wide, with iron bands",
          acceptance: acceptanceExample,
        },
      ],
    },
    result: object({
      items: list(
        object({
          id,
          name: text(),
          "folder?": text(),
          "exportsAs?": text("Its name in a release, when that is another."),
        }),
      ),
    }),
  },
  {
    command: "model build",
    kind: "model",
    items: "models",
    words: ["model"],
    changes: "adds",
    scripts: true,
    summary: "Build models with TypeScript scripts, one or many",
    description:
      "Build models from TypeScript scripts, one or up to 100. Each succeeds or fails alone, and one that fails saves nothing: correct its code and send it again. Returns geometry, automatic checks and a preview; for several a short line each and numbered sheets. For a model that has versions, code is its whole new script; for a smaller change use model_refine.",
    input: {
      models: list(
        object({
          model,
          code: text(
            code,
            'TypeScript, or @file with the path of a script. It imports its words from "flesh" and ends with export default { part, … }. Y up, metres, standing on y = 0, front facing +Z. The guide\'s `flesh` page has every word.',
          ),
          "note?": text("What this version is, in a line."),
          "palette?": palette("the one it was built with, else the pack's only one,"),
          "references?": references,
        }),
        { minItems: 1, maxItems: 100 },
      ),
      ...pictures,
    },
    rules: ["Each model once."],
    examples: {
      models: [
        {
          model: "Crate",
          code: 'import { crate } from "market_parts";\nexport default crate();',
          note: "First build",
        },
      ],
    },
    result: ref("Builds"),
    images: buildPictures,
    notPassed: buildNotPassed,
  },
  {
    command: "model refine",
    kind: "model",
    items: "models",
    words: ["model"],
    changes: "adds",
    scripts: true,
    summary: "Change models with edits to their scripts, or rebuild what a changed module affects",
    description:
      'Save new versions of models. For each, send edits, exact replacements in the current version\'s script, or code, which changes that version\'s finished model, such as an import: import model from "model", import { moving } from "flesh", export default moving(model, { parts }) with the parts that change; the rest stays. With neither, the script runs again on changed modules. module does that for every model made with an older version of it.',
    input: {
      "models?": list(
        object({
          model,
          "edits?": edits("Applied in order to script.code of model_show."),
          "code?": text(code, "What changes in the finished model. Or @file, its path."),
          "note?": text("What changed, in a line."),
          "expected?": version(
            "The version you based this on. Fails with `conflict` if another is current.",
          ),
          "palette?": palette("the one it was built with, else the pack's only one,"),
          "references?": references,
        }),
        { minItems: 1, maxItems: 100 },
      ),
      "module?": moduleName("Instead of models: the changed module's name."),
      "only?": list(model, { minItems: 1 }, "With module: just these models."),
      ...pictures,
    },
    rules: [
      "One of models and module. only goes with module. Each model once.",
      "edits or code, not both.",
      "edits need a version that has a script, and so does an item with neither.",
      "A model without a version is refused: model_build makes its first.",
    ],
    examples: { models: [{ model: "Crate", edits: editsExample, note: "Rounder knob" }] },
    result: ref("Builds"),
    images: buildPictures,
    notPassed: buildNotPassed,
  },
  {
    command: "model edit",
    kind: "write",
    items: "edits",
    words: ["models"],
    summary: "Change models' names, briefs, folders, tags, budget, collision or current version",
    description:
      "Change any number of models in one call: name, brief, folder, tags, role, triangle budget, collision, acceptance, provenance or current version. Each edit lists its models and the changes they share. Fields left out stay; null takes one away. Edits apply in order, and nothing changes if one is wrong. A model becomes ready through review_start, not here.",
    input: {
      edits: list(
        object({
          models: list(model, { minItems: 1 }),
          "name?": name,
          "brief?": text(),
          "folder?": orNull(folder),
          "tags?": list(text(), "Replaces all of them."),
          "addTags?": list(text()),
          "removeTags?": list(text()),
          "role?": role,
          "collision?": oneOf(
            "auto|box|convex|trimesh|none",
            "What the model collides as in Godot, when the shapes Automodel picks are wrong: a decal needs none, a pile the player only walks around can be a box. auto goes back to the shapes that fit. A moving jointed part gets its own shape that follows it, and a skinned piece one capsule on its root; box and convex apply to these too, but a trimesh can only be static, so moving parts get hulls.",
          ),
          "provenance?": orNull({
            ...provenance(),
            description:
              "Replaces the whole provenance. Credit the user's own work from profile in pack_show.",
          }),
          "triangleBudget?": orNull(
            budget("This model's triangle limit, for a brief that states one. null: the pack's."),
          ),
          "acceptance?": orNull(
            acceptance(
              "Replaces what every build is checked against, and must pass before the model can be ready. The axes are a script's: Y up, the front at +Z. Voxel models: voxelSize puts every face and vertex on that grid. Kit pieces: grid is the cell size along each axis that must tile, so a wall 2 m long and 3 m tall is x 2, y 3. Ground tiles: edges name the sides, and need equal grid.x and grid.z. skeleton humanoid is for bones made by person(…) in the script. pivot is for a model that turns or mounts elsewhere than its bottom centre: a door hinged on its left edge is x min, a lantern hung from its top is y max, and any leaves an axis unchecked.",
            ),
          ),
          "current?": version("The version to use from now on."),
          "ready?": bool({ const: false }, "Takes back an approval. Only a review gives one."),
        }),
        { minItems: 1 },
      ),
    },
    rules: [
      "name, brief, acceptance and current go with a single model.",
      "tags doesn't go with addTags or removeTags.",
      acceptanceRule,
    ],
    examples: {
      edits: [{ models: ["Crate", "Barrel"], folder: "Props/Market", addTags: ["wood"] }],
    },
    result: object({
      total: int(),
      items: list(
        object({
          id,
          name: text(),
          status,
          "folder?": text(),
          "role?": oneOf("scene-support"),
          "tags?": list(text()),
          "collision?": oneOf("box|convex|trimesh|none"),
          "provenance?": ref("Provenance"),
          "triangleBudget?": ref("Budget"),
          "acceptance?": ref("Acceptance"),
          "current?": ref("Version"),
        }),
        "The first 50. The fields after role are those that were changed, as they are now, if set.",
      ),
    }),
  },
  {
    command: "model inspect",
    kind: "model",
    words: ["model"],
    changes: "adds",
    summary: "Draw a model from one view, or as a review or close-up sheet",
    description:
      "Draw a model's current version, or an older one with version. review is a sheet of five views; contacts are close-ups of the places the checks named, and where parts cross or leave a slit; portrait is a character's head; world is the pack's world. wireframe shows the exported triangles as dark lines on grey clay.",
    input: {
      model,
      "view?": oneOf(
        "perspective|front|side|back|left|top|bottom|low|review|contacts|expressions|portrait|wireframe|world",
        { default: "perspective" },
      ),
      "version?": version("The current one, if left out."),
      "node?": text({ minLength: 1, maxLength: 255 }),
      "clip?": text({ minLength: 1, maxLength: 255 }),
      "seconds?": number({ minimum: 0 }),
      ...writesPicture,
    },
    rules: [
      "seconds goes with clip. node and clip don't go with the views world, contacts and expressions.",
    ],
    result: object({
      ...modelVersion,
      view: text(),
      "node?": text(),
      "clip?": text(),
      "seconds?": number(),
      checks: ref("Checks"),
      geometry: ref("Geometry"),
      "layout?": object(
        {
          width: int(),
          height: int(),
          panels: list(
            object({
              ...pixels,
              "view?": text(),
              "purpose?": text(),
              "kind?": text(),
              "parts?": list(text()),
              "location?": place,
              "camera?": place,
              "finding?": text(),
              "gap?": number("Metres."),
            }),
          ),
        },
        "Where each picture is in a sheet, in pixels from its top left.",
      ),
      "world?": ref("InWorld"),
      "file?": file,
    }),
    images: "one",
  },
  {
    command: "model query",
    kind: "model",
    words: ["model"],
    changes: "nothing",
    scripts: true,
    summary: "Run a TypeScript script on a saved model and read what it prints, saving nothing",
    description:
      'Ask about a saved model with TypeScript that prints: import model, { parts, clips, bones, sockets } from "model"; console.log(parts, model.lid.bounds). model has the shape of every part by name. Returns what console.log said, and saves nothing. To try a change, use model_refine with save: false.',
    input: {
      model,
      code: text(
        code,
        "TypeScript that prints with console.log. Y is up, as in a script that builds.",
      ),
    },
    rules: ["The script exports nothing."],
    result: object({ ...modelVersion, printed: text(), geometry: ref("Geometry") }),
  },
  {
    command: "model complexity",
    kind: "read",
    words: ["model"],
    summary: "Count a model's triangles, materials and textures, against its last version",
    description:
      "Count what a model costs to draw: triangles, vertices, draws, materials, textures, bytes, and its heaviest parts. Compares with the version it was made from by default. Use before and after low-poly edits to measure changes; counts do not prove visual quality.",
    input: {
      model,
      "version?": version("The current one, if left out."),
      "compareTo?": version("Else the version it was made from, or the one before."),
      "parts?": int({ default: 12, minimum: 1, maximum: 40 }, "How many of the heaviest."),
    },
    result: object({
      ...modelVersion,
      ...counts,
      size,
      budget: object({ triangles: int(), source: oneOf("model|pack|default"), over: bool() }),
      heaviest: list(object({ name: text(), triangles: int(), vertices: int() })),
      parts: int(),
      "comparison?": object({
        version: ref("Version"),
        ...counts,
        change: object(counts, "This version's numbers less the other's."),
      }),
      warnings: list(text()),
    }),
  },
  {
    command: "model textures",
    kind: "read",
    words: ["model"],
    changes: "adds",
    summary: "Look at a model's textures by themselves, and save them",
    description:
      "Look at the textures inside a model's GLB, flat, as an engine loads them: colour, normal, roughness and metal. Gives each one's use, size in pixels and bytes.",
    input: {
      model,
      "texture?": text("One of them, by its name."),
      ...writes("Also write them here, a folder."),
    },
    result: object({
      items: list(
        object({
          name: text(),
          uses: list(text()),
          "width?": int(),
          "height?": int(),
          bytes: int(),
          "file?": file,
        }),
      ),
    }),
    images: "the textures, at most the first 8",
  },
  {
    command: "model play",
    kind: "render",
    words: ["model"],
    changes: "adds",
    summary: "Play a model's animation clips as rows of frames, with measurements",
    description:
      "Play every animation clip of a model's current version and return two rows of frames per clip, from the front three-quarter and from the side (times labelled), with measurements: how far parts move and turn from rest, the lowest point reached relative to the ground, and for looping clips how far the last pose is from the first. defects lists problems found by measurement. Judge the frames yourself too: parts must stay joined at their pivots, skinned meshes must bend smoothly without collapsing or leaving pieces behind, and each clip must read as its name. A review of an animated model runs this playback first.",
    input: { model, ...writesPicture },
    result: object({
      ...modelVersion,
      clips: list(
        object({
          name: text(),
          seconds: number(),
          loop: bool(),
          tracks: int(),
          unboundTracks: list(text()),
          move: number("Metres."),
          turn: number("Degrees."),
          lowest: number("Metres."),
          "expression?": number(),
          "loopGap?": object({ move: number("Metres."), turn: number("Degrees.") }),
          "rootTravel?": number("Metres."),
          defects: list(text()),
        }),
      ),
      frames: int("In each row."),
      views: list(text()),
      "file?": file,
    }),
    images: "one sheet: a row of frames for each clip and view",
  },
  {
    command: "model game-camera",
    kind: "render",
    words: ["models"],
    changes: "adds",
    summary: "Inspect models at game resolution and several camera distances",
    description:
      "Inspect models through a game camera at low resolution, with nearest texture sampling and no anti-aliasing. One PNG, models in rows and distances in columns. Each panel looks straight at the model's centre from the front.",
    input: {
      models: list(model, { minItems: 1, maxItems: 8 }),
      fov: number({ exclusiveMinimum: 0 }, "Vertical, in degrees."),
      distances: list(
        number({ exclusiveMinimum: 0, maximum: 10000 }),
        { minItems: 1, maxItems: 6 },
        "Metres.",
      ),
      "width?": int({ default: 640, minimum: 1, maximum: 4096 }, "Of a panel, in pixels."),
      "height?": int({ default: 360, minimum: 1, maximum: 4096 }),
      ...writesPicture,
    },
    rules: ["The sheet is at most 4096 pixels a side and 4,194,304 in all."],
    result: object({
      width: int(),
      height: int(),
      fov: number(),
      distances: list(number()),
      items: list(object(modelVersion)),
      "file?": file,
    }),
    images: "one sheet: a row for each model, a column for each distance",
  },
  {
    command: "model import",
    kind: "model",
    words: ["files"],
    changes: "adds",
    summary: "Import GLB, glTF, FBX or VOX files as models",
    description:
      "Import GLB, glTF, FBX or VOX files, each as a new model, or one file as a new version of model. One file returns checks and a preview; several return one line each. samples adds free CC0 models by Kenney to try scenes with.",
    input: {
      "files?": list(text({ minLength: 1 }), { minItems: 1, maxItems: 100 }),
      "samples?": list(oneOf("tree|cart|lantern|rock-large"), { minItems: 1, maxItems: 4 }),
      "model?": named("Add one file to this model instead."),
      "name?": text({ minLength: 1, maxLength: 120 }, "For one file; else its file name."),
      "folder?": text({ maxLength: 240 }, "Folder in the pack for new models."),
      "note?": text("What this version is, in a line."),
      "code?": text(code, "The script that made the file, to keep with the version. It isn't run."),
    },
    rules: [
      "files or samples, not both.",
      "model, name and note go with one file, and code with model.",
    ],
    result: object({
      items: list(
        object({
          "file?": text("Its path, whole."),
          "sample?": text(),
          "id?": id,
          "name?": text(),
          "version?": ref("Version"),
          "triangles?": int(),
          "materials?": int(),
          "size?": size,
          "checks?": ref("Checks"),
          "error?": ref("Error"),
        }),
      ),
    }),
    images: "the preview of a single file or sample",
    notPassed: "a file couldn't be imported, or the one file fails its checks",
  },
  {
    command: "model export",
    kind: "model",
    words: ["models"],
    changes: "adds",
    summary: "Write models to GLB or FBX files, or the VOX file a version has",
    description:
      "Write models' current versions to files in a folder. A file is named after its model in lower case with hyphens: Market stall becomes market-stall.glb. vox writes the file a version has, if it has one. for: unreal writes an FBX per clip, such as market-stall-open.fbx. A release is pack_release.",
    input: {
      models: list(model, { minItems: 1, maxItems: 500 }),
      to: text({ minLength: 1 }, "Folder, or for one model a file with the format's ending."),
      "format?": oneOf("glb|fbx|vox", { default: "glb" }),
      "for?": oneOf("unreal", "With fbx: a file per clip, as Unreal reads only a file's first."),
      "overwrite?": bool("Replace files that are there."),
    },
    rules: ["for: unreal goes with format: fbx."],
    result: object({
      items: list(
        object({
          id,
          name: text(),
          "file?": file,
          "clip?": text(),
          "releaseBytes?": int(),
          "leftOut?": list(text(), "What FBX can't hold."),
          "error?": ref("Error"),
        }),
      ),
    }),
    notPassed: "a model couldn't be written",
  },
];
