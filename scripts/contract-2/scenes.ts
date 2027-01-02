import type { Operation } from "./operation.ts";
import {
  bool,
  changed,
  color,
  effectName,
  either,
  file,
  from,
  id,
  int,
  list,
  named,
  names,
  number,
  object,
  oneOf,
  orNull,
  page,
  partly,
  ref,
  saved,
  text,
  thing,
  writes,
  xyz,
  yes,
  type Schema,
} from "./shapes.ts";

const scene = named("The pack's first, if left out.");
const sceneName = text({ minLength: 1, maxLength: 80 });
const objects = (minItems = 1, ...given: (string | Schema)[]) =>
  list(named(), { minItems }, ...given);
const scale = number({ exclusiveMinimum: 0 });

const slotColors = names(
  orNull(either([color(), object({ color: color(), "shadow?": color(), "highlight?": color() })])),
);
const pose = object({ clip: text(), seconds: number() }, "Holds that moment of a clip.");
const attach = object({
  to: named(),
  spot: text({ minLength: 1 }),
  "with?": text({ minLength: 1 }),
});
const placed = { "position?": xyz(), "rotation?": xyz(), "scale?": scale, "hidden?": bool() };
const looks = { "colors?": orNull(slotColors), "pose?": orNull(pose) };

const arrays = list(
  object({
    shape: oneOf("row|grid|circle|chain|spots|map"),
    "count?": int(
      { minimum: 1, maximum: 200 },
      "Run repetitions for chain, otherwise total, with the objects copied.",
    ),
    "spacing?": either(
      [scale, list(scale, { minItems: 2, maxItems: 2 })],
      "Row, grid: metres between origins; a grid also takes [X, Z].",
    ),
    "axis?": oneOf("x|z", { default: "x" }, "Row: its direction."),
    "columns?": int(
      { minimum: 1, maximum: 200 },
      "Grid: objects per row along X; about √count by default.",
    ),
    "radius?": number({ exclusiveMinimum: 0 }, "Circle: metres from the centre."),
    "facing?": oneOf(
      "center|outward",
      "Circle: turn fronts (+Z) to the centre or away; omit to keep. Copied objects stay: the ring lies in front of them, or behind.",
    ),
    "part?": text(
      { minLength: 1 },
      "One kit node of model, or * for all separateParts in a row, grid or circle without count.",
    ),
    "legend?": names(
      named(),
      "map: each symbol's ground tile. In rows a digit after it is quarter turns, a dot an empty cell.",
    ),
    "rows?": list(text()),
    "run?": list(object({ model: named(), count: int({ exclusiveMinimum: 0, maximum: 1000 }) }), {
      minItems: 1,
      maxItems: 1000,
    }),
    "spot?": text({ minLength: 1 }),
    "with?": text({ minLength: 1 }),
    "onto?": named(),
    "model?": named("New objects of this model."),
    "objects?": objects(
      1,
      { maxItems: 200 },
      "Or copies of these objects as one set (a table with its chairs), which stay as the first of count.",
    ),
    "position?": xyz("First origin for map or chain, centre for row/grid/circle."),
    "rotation?": xyz("model only."),
    "scale?": number({ exclusiveMinimum: 0 }, "model only."),
    ...looks,
    "jitter?": object(
      {
        "position?": number(
          { minimum: 0, maximum: 10 },
          "Up to this many metres off each slot, along X and Z.",
        ),
        "rotation?": number(
          { minimum: 0, maximum: 180 },
          "Up to this many degrees of turn about Y.",
        ),
        "scale?": number(
          { minimum: 0, maximum: 0.9 },
          "Up to this fraction bigger or smaller; 0.1 is ±10%.",
        ),
        "seed?": int("The same seed repeats the variation."),
      },
      "Seeded variation for natural rows.",
    ),
    "group?": either(
      [yes(), sceneName],
      'A new group for the array, named, or true for "Barrel row".',
    ),
  }),
  { minItems: 1, maxItems: 50 },
  "chain repeats run count times joining spot to with. spots fills every free spot of model onto; a trailing * matches a prefix. World axes. After add; at most 1000 new objects per call.",
);

/** A part of a look as it is changed: what is given merges into what is there. */
const merged = (name: string, ...given: string[]): Schema =>
  given.reduce((schema, description) => ({ ...schema, description }), {
    ...partly(saved("look").properties[name]),
  });
const { id: _id, ...skyFields } = saved("look").properties.sky.properties;
const look = object(
  {
    "preset?": oneOf(
      "studio|morning|golden|sunset|mist|moonlight",
      { also: { day: "morning", warm: "golden", dusk: "sunset", night: "moonlight" } },
      "Sets the light, before the rest. Keeps sky, post, floor.show and a chosen floor color.",
    ),
    "background?": color(),
    "gradient?": orNull(merged("gradient")),
    "sky?": orNull(
      object(
        {
          id: named("One of sky_list."),
          ...Object.fromEntries(
            Object.entries<Schema>(skyFields).map(([name, schema]) => [`${name}?`, schema]),
          ),
        },
        "The environment map that lights the scene. A new, turned or dimmed one moves the sun, unless sun is given too.",
      ),
    ),
    "floor?": merged("floor", "none is for a scene in the air or in space."),
    "fog?": merged("fog"),
    "sun?": merged("sun"),
    "ambient?": merged("ambient"),
    "exposure?": saved("look").properties.exposure,
    "post?": orNull({
      ...partly(saved("postprocessing")),
      description: "enabled: true turns on bloom, ambient occlusion, vignette and grading.",
    }),
  },
  "Its colours and light. Each part merges into what the scene has; null takes one away.",
);

const newId = named("Leave out for a new one.");
const light = changed(saved("light"), {
  "id?": newId,
  "decay?": { ...saved("light").properties.decay, default: 2 },
  "castShadow?": bool({ default: false }),
  "enabled?": bool({ default: true }),
});
const emitter = changed(saved("emitter"), {
  "id?": newId,
  "seed?": int({ default: 1, minimum: 0, maximum: 2147483647 }),
});
const effect = object({
  "id?": newId,
  set: effectName(),
  effect: effectName(),
  "position?": xyz(),
  "attached?": object({ to: named(), spot: text({ pattern: "^socket_.+" }) }),
  "size?": number({ default: 1, minimum: 0, maximum: 100 }),
  "seed?": int({ minimum: 0, maximum: 65535 }),
  "amount?": number({ default: 1, minimum: 0, maximum: 1 }),
  "tint?": color({ default: "#ffffff" }),
  "wind?": xyz({ default: [0, 0, 0] }, "Metres a second."),
});

const fov = number({ minimum: 5, maximum: 120 }, "Vertical, in degrees.");
const framing = {
  "position?": xyz(),
  "target?": xyz(),
  "projection?": oneOf("perspective|orthographic"),
  "fov?": fov,
  "viewHeight?": number(
    { exclusiveMinimum: 0, maximum: 10000 },
    "Metres the picture's height covers, for orthographic.",
  ),
  "frame?": either(
    [{ type: "string", const: "all" }, objects(1, { maxItems: 1000 })],
    "all, or the objects to put in view. Without view the camera looks the same way as before, from as far as it takes.",
  ),
  "view?": oneOf("front|back|right|left|top|bottom", "The side to look from instead, straight on."),
};
const framingRules = [
  "position doesn't go with frame, nor with view.",
  "position differs from target. Each framed object once.",
];
const pixels = (...given: (string | Schema)[]) => int({ minimum: 64, maximum: 4096 }, ...given);
const picture = { width: int(), height: int() };
const seen = {
  id,
  name: text(),
  camera: ref("Camera"),
  "bounds?": ref("Bounds"),
  ...picture,
  objects: ref("Drawn"),
};
const counted = object({ id, name: text(), objects: int() });

const { fps, ...ofFilm } = saved("film").properties;
const film = {
  ...saved("film"),
  required: ["seconds"],
  properties: {
    ...ofFilm,
    fps: { ...fps, default: 30 },
    objects: { ...saved("film").properties.objects, items: saved("motion") },
  },
  description:
    "A video of the shot; the scene itself stays still. The camera moves by orbit or cameraKeys, and objects by clip, path or both. The guide's page releases explains them.",
};

const A = "5c1f3f0e-8f1b-4b7e-9d55-0b6f6a1f2c11";
const B = "a3b1c9d2-47e0-4f3a-8c26-91d7e5f0b842";

export const scenes: Operation[] = [
  {
    command: "scene create",
    kind: "write",
    words: ["name"],
    changes: "adds",
    summary: "Create a scene, empty or as a copy",
    description: "Create an empty scene, or a copy of one. Place models in it with scene_arrange.",
    input: { name: sceneName, "from?": named("The scene to copy.") },
    rules: ["A scene's name is its own in the pack."],
    result: counted,
  },
  {
    command: "scene edit",
    kind: "write",
    words: ["scene"],
    changes: "adds",
    summary: "Rename a scene",
    description: "Rename a scene.",
    input: { scene: named(), name: sceneName },
    rules: ["A scene's name is its own in the pack."],
    result: counted,
  },
  {
    command: "scene list",
    kind: "read",
    words: ["query"],
    summary: "List a pack's scenes",
    description: "List a pack's scenes, with how many objects each has.",
    input: { "query?": text({ minLength: 1, maxLength: 80 }, "Part of the name."), ...from },
    result: page(counted),
  },
  {
    command: "scene show",
    kind: "read",
    jobWith: "picture",
    words: ["scene"],
    summary: "See a scene, with its objects, bounds and camera",
    description:
      "Read a scene: its camera, bounds and each object's place and bounds. Metres, Y up, rotations in degrees. Of more than 80 objects it counts them by model: query or objects list some of them, up to 150. picture: true also draws it.",
    input: {
      "scene?": scene,
      "query?": text(
        { maxLength: 80 },
        "Lists only objects whose model or group name contains this, any case.",
      ),
      "objects?": objects(1, { maxItems: 150 }),
      "include?": list(
        oneOf("look|colors"),
        "Also its light, sky, terrain and effects (look), or the colour slots of each model listed (colors).",
      ),
      "picture?": bool(),
    },
    result: object({
      id,
      name: text(),
      camera: ref("Camera"),
      "bounds?": ref("Bounds"),
      fit: ref("Fit"),
      objects: page(ref("Object")),
      "byModel?": page(object({ id, name: text(), count: int(), "bounds?": ref("Bounds") })),
      groups: list(ref("GroupInList")),
      shots: list(object({ id, name: text(), ...picture, "film?": number("Its seconds.") })),
      ...Object.fromEntries(
        ["look", "terrain", "water", "lights", "particles", "effects"].map((name) => [
          `${name}?`,
          saved("scene").properties[name],
        ]),
      ),
      "colors?": names(names(ref("Color")), "Each listed model's colours by slot."),
    }),
    images: "with picture one, a quick look",
  },
  {
    command: "scene arrange",
    kind: "write",
    words: ["scene"],
    listedFields: ["pack", "scene", "clear", "add", "change", "remove"],
    summary: "Place, move, group and light models in a scene, with terrain and water",
    description:
      'Batch scene edits, all or nothing. Metres, Y up, +Z front, degrees. Place origins or named kit parts. arrays repeats parts or maps tiles. clear removes objects first. look takes { preset }: studio, morning, golden, sunset, mist or moonlight. colors uses scene_show { include: ["colors"] } slots, null resets one. View with scene_capture.',
    input: {
      "scene?": named(),
      "clear?": yes("Remove every object first."),
      "add?": list(
        object({
          model: named(),
          "part?": text({ minLength: 1 }, "Exact kit node name."),
          ...placed,
          "colors?": slotColors,
          "pose?": pose,
          "attach?": attach,
        }),
        { minItems: 1 },
      ),
      "change?": list(object({ object: named(), ...placed, ...looks, "attach?": orNull(attach) }), {
        minItems: 1,
      }),
      "duplicate?": list(
        object({ object: named(), ...placed, ...looks }),
        { minItems: 1 },
        'Copy objects, starting from their transform and colours. Copies of a whole group form a new group ("Stall copy"); copies of some members join theirs.',
      ),
      "arrays?": arrays,
      "align?": list(
        object({ objects: objects(2), axis: oneOf("x|y|z"), to: oneOf("min|center|max") }),
        { minItems: 1 },
        "Line up objects' bounds on one axis; y min levels their bottoms.",
      ),
      "distribute?": list(
        object({
          objects: objects(2),
          axis: oneOf("x|y|z"),
          "gap?": number(
            { minimum: 0 },
            "Metres between bounds; omit to keep the ends and even the gaps.",
          ),
        }),
        { minItems: 1 },
        "Space objects evenly along an axis in their order, after align.",
      ),
      "remove?": objects(),
      "groups?": list(
        object({
          "group?": named("Omit, with objects, for a new group."),
          "name?": sceneName,
          "objects?": objects(),
          "hidden?": bool(),
          "move?": xyz(),
          "rotate?": xyz(),
          "scale?": scale,
          "ungroup?": yes(),
        }),
        { minItems: 1 },
        "Make, change or dissolve groups; objects leave their old group. rotate and scale act about the members' centre. Objects added in this call have no IDs yet.",
      ),
      "reseat?": bool("Move attached pieces back onto rebuilt spots."),
      "look?": look,
      "terrain?": orNull({
        ...saved("terrain"),
        description:
          "Replaces the terrain: width X, depth Z, center [X,Z], top at Y=0, thickness below it; a disc may be elliptical. Place objects on ground of scene_show.",
      }),
      "water?": orNull({
        ...saved("water"),
        description: "Replaces the still water surface; a disc may be elliptical.",
      }),
      "lights?": list(
        light,
        { maxItems: 12 },
        "Replaces the point and spot lights; keep their IDs. target, angle and penumbra are for spots only, which need them. A warm lantern usually needs 8–25 candela. At most 4 shadow-casting lights and 12 shadow views (point 6, spot 1). No visible bulb.",
      ),
      "particles?": list(
        emitter,
        { maxItems: 8 },
        "Replaces the particle emitters: up to 8, 4000 particles.",
      ),
      "effects?": list(effect, "Replaces the effects. Each has a position or is attached."),
    },
    rules: [
      "Its parts apply in the order of the fields here.",
      "One call adds at most 1,000 objects. Everything in it is saved, or nothing.",
      "An array takes model or objects, not both, and only the fields that its shape uses.",
      "An object of add has part or pose, not both.",
      "If scene is left out and the pack has none, it is made, with the name Scene.",
    ],
    examples: {
      add: [{ model: "Crate", position: [1.5, 0, 0], rotation: [0, 25, 0] }],
      change: [{ object: A, position: [2, 0, 1], colors: { Wood: "#909090" } }],
      duplicate: [{ object: A, position: [3, 0, 0] }],
      arrays: [
        { shape: "row", model: "Fence", count: 6, spacing: 2, position: [0, 0, -4] },
        {
          shape: "map",
          position: [0, 0, 0],
          legend: { g: "Grass", b: "Bank" },
          rows: ["b b1 .", "g g g"],
        },
      ],
      align: [{ objects: [A, B], axis: "y", to: "min" }],
      distribute: [{ objects: [A, B], axis: "x", gap: 0.5 }],
      groups: [{ name: "Stall", objects: [A, B] }],
      look: { preset: "sunset", sun: { elevation: 12, intensity: 2 }, post: { enabled: true } },
      terrain: {
        shape: "disc",
        width: 20,
        depth: 20,
        thickness: 0.5,
        center: [0, 0],
        topColor: "#909090",
        sideColor: "#606060",
      },
      water: {
        shape: "rectangle",
        width: 30,
        depth: 12,
        center: [0, 10],
        level: -0.2,
        color: "#808080",
        opacity: 0.8,
      },
      lights: [
        {
          type: "point",
          name: "Lantern",
          position: [0, 2, 0],
          color: "#ffffff",
          intensity: 12,
          distance: 6,
          decay: 2,
          castShadow: false,
        },
      ],
      particles: [
        {
          name: "Fireflies",
          preset: "fireflies",
          center: [0, 1.5, 0],
          bounds: [8, 3, 8],
          count: 80,
          color: "#ffffff",
          size: 0.1,
          speed: 0.8,
        },
      ],
      effects: [{ set: "mist", effect: "steam", position: [0, 1, 0] }],
    },
    result: object({
      id,
      name: text(),
      fit: ref("Fit"),
      objects: int(),
      created: page(changed(shownObject(), { model: undefined })),
      "groups?": list(ref("GroupInList"), "Those the call made or changed."),
      "look?": { ...saved("scene").properties.look, description: "If the call changed it." },
      "notes?": list(text(), "Such as a light that an object shuts in."),
    }),
  },
  {
    command: "scene camera",
    kind: "render",
    words: ["scene"],
    summary: "Frame a scene with its camera",
    description:
      "Place a scene's camera, saved with it: frame puts objects in view, with view for a side; or give position and target, Y up, in metres. Without a change it shows what the camera sees now. Returns a quick picture. scene_shot saves a named view, or a film.",
    input: {
      "scene?": named(),
      ...framing,
      "focus?": named("Focus depth of field on this object, which turns it on."),
      "save?": bool({ default: true }, "False only looks."),
    },
    rules: framingRules,
    result: object(seen),
    images: "one, a quick look",
  },
  {
    command: "scene shot",
    kind: "render",
    words: ["name"],
    summary: "Save a named view of a scene, or a film of it",
    description:
      "Save a named view of a scene at its own size, new or changed: for a game's view and resolution, or a film. Its camera is framed as with scene_camera, or starts as the scene's. scene_capture renders it. Returns a quick picture, or eight frames.",
    input: {
      name: sceneName,
      "scene?": scene,
      "width?": pixels({ default: 1280 }, "In pixels."),
      "height?": pixels({ default: 720 }),
      ...framing,
      "film?": orNull(film),
      "world?": either(
        [yes(), xyz()],
        "Show every later build in this shot too; a model the scene lacks stands at this point, or at the origin with true.",
      ),
    },
    rules: [
      ...framingRules,
      "A shot that is there keeps what is left out.",
      "A shot with a film is at most 1920 by 1080.",
      "A film has orbit or cameraKeys, not both, and each key is later than the one before. Each of its objects has object or model, and clip or path; path goes with object, and closed and turn with path.",
    ],
    examples: {
      film: {
        seconds: 6,
        fps: 30,
        loop: true,
        orbit: 360,
        objects: [{ model: "Fan", clip: "spin" }],
      },
      world: [2, 0, 1],
    },
    result: object({
      id,
      name: text(),
      scene: thing,
      ...picture,
      camera: ref("Camera"),
      "world?": object({ at: ref("Vector3") }),
      "film?": object({
        seconds: number(),
        fps: int(),
        frames: int(),
        ...picture,
        "seam?": ref("Seam"),
        "notes?": list(text()),
      }),
    }),
    images: "one, a quick look; a film's sheet of eight frames",
  },
  {
    command: "scene capture",
    kind: "render",
    words: ["scene"],
    changes: "adds",
    summary: "Render a scene to a picture, or film a shot, saved in the pack and to a file",
    description:
      "Render a scene from its camera, with traced light, and save the PNG in the pack. shot looks through a saved shot; format webm or gif films it, in the quick look that scene_shot shows, or with traced: true in traced light. to also writes the file there.",
    input: {
      "scene?": named(),
      "shot?": named("Instead of the scene's camera."),
      "width?": pixels("Default 1280, or the shot's."),
      "height?": pixels("Default 960, or the shot's."),
      "format?": oneOf(
        "png|webm|gif",
        { default: "png" },
        "A GIF is far larger than a WebM: film it smaller.",
      ),
      "traced?": bool(
        "Trace the light of every frame of a film, which takes far longer. A PNG always is.",
      ),
      ...writes("Also write it here: a folder, or a file with the format's ending."),
    },
    rules: ["webm and gif need a shot that has a film, at most 1920 by 1080."],
    result: object({
      id,
      "name?": text(),
      type: oneOf("png|webm|gif"),
      file,
      scene: thing,
      "shot?": thing,
      camera: ref("Camera"),
      "bounds?": ref("Bounds"),
      ...picture,
      "seconds?": number(),
      "fps?": int(),
      "frames?": int(),
      "seam?": ref("Seam"),
      "notes?": list(text()),
      "written?": { ...file, description: "The copy at to." },
    }),
    images: "the picture; a film's sheet of eight frames",
  },
  {
    command: "scene ground",
    kind: "render",
    words: ["scene"],
    summary: "Stand a scene's objects on the ground below them",
    description:
      "Stand objects on the terrain or floor below them, every one or those named, by their real bounds. Keeps X, Z, rotation and scale, and saves the new heights. Returns a quick picture; scene_show has each object's bounds.",
    input: { "scene?": scene, "objects?": objects(1, { maxItems: 1000 }) },
    rules: ["Each object once."],
    result: object({
      ...seen,
      objects: object({ drawn: int(), "framed?": int() }),
    }),
    images: "one, a quick look",
  },
];

/** What an arrangement says of an object that it made. */
function shownObject(): Schema {
  const { properties } = saved("object");
  return changed(saved("object"), { "group?": thing, "attached?": properties.attached });
}
