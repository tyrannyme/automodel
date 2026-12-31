---
name: scenes
description: Arrange models, ground, light, sky and camera into a scene, and take pictures or films of it. Read it for line-ups, store pictures, demo places and animated shots.
---

# Scenes

Choose one subject, one time of day and one angle before anything else. A **line-up** wants plain ground, even light and every
model whole. A **place** wants depth and a story.

Positions are metres with Y up, as in scripts; rotations are radians. Pass the `sceneId`: without it you change the first scene, maybe
not the one the person looks at. `manage_playground_scene` makes or copies one for each purpose.

## The round

1. `playground_context` shows the picture, the IDs, each object's real bounds and the camera. Place things from bounds, not from memory.
2. `arrange_playground` changes the scene. It returns no picture.
3. `ground_playground` with the IDs of what stands on the ground returns one. Leave out what floats, hangs or is stacked.
   Do it again after any change to terrain, turn or scale.
4. `set_playground_camera` frames it, and returns one too. `frameObjectIds` fits what you name.
5. Say the largest fault you see and change the one or two things that cause it. Then look again.
6. `capture_playground` at the final size, with the light traced. Another shape of picture crops differently, so look at that
   file too.

`arrange_playground` in short:

- `arrays` repeat a model in a `row`, `grid` or `circle`, with a little `jitter: { position: 0.2 }` for crops or rubble; `align` and `distribute`
  line up what is there. Don't type fifty positions.
- `groups` name what belongs together, a stall and its crates. Move, turn or hide it as one.
- `colors` on an instance gives a copy other colours. `modelColors` in the context lists the names. After
  `finish` that is one, `Paint`, and tints the whole model. For a team's colour on one part, give that part a named `material` in the script.
- Lift what stands on ground tiles by 0.01 m. Two faces at the same height flicker, and `fit` says so.
- `attach`, `chain`, `spots` and ground `map`s are in `guide { topic: "kits" }`.
- `environment` and `postprocessing` merge, and `null` resets them. `lights`, `terrain`, `water`, `particles` and `effects` replace what
  was there: send all of them to change one. A background or lighting preset clears your own values, even the same one again.

## Compose a place

- The subject and what is going on there come first. Then a path that leads to it, a few low things near the camera's edges, taller,
  quieter shapes behind. Near, middle and far must read before you add fog or blur.
- Clusters with gaps, uneven in height and spacing. A straight row of equal copies is a shop shelf.
- Check it against the brief's nouns. A roadside needs a road. If scenery is missing, build it as a model: light can't replace it.
- Camera at eye or working height, `fov: 35`, from three quarters. `frameAll` leaves the subject small.
- A base for a small world: `terrain: { width: 16, depth: 12, thickness: 0.4, center: [0, 0], hillHeight: 0.35, hillScale: 5, hillSeed: 7 }`
  with quiet colours. Keep `hillHeight: 0` where pieces must meet. Show its edge only for a deliberate diorama.

A **line-up or product shot**: `ground: "plain"`, `lighting: "studio"`, a sky colour the subject stands out from, a clear gap around every
outline, no effects. `projection: "orthographic"` for a catalogue.

## Light and sky

Take the sky, the sun and the fill from the place and hour in the pack's style. Starting points for `environment`:

| Hour           | Sky top, horizon      | Sun: colour, height, strength | Fill                       | Also                            |
| -------------- | --------------------- | ----------------------------- | -------------------------- | ------------------------------- |
| Hazy afternoon | `#89abc1`, `#eee3c8`  | `#ffe3bd`, 35°, 2             | `#c5d7df` / `#b9a994`, 1.2 | `fogDensity: 0.012`             |
| Cool morning   | `#82b9dd`, `#d7e8ee`  | `#edf5ff`, 25°, 2             | `#c0daf1`, 1.2             | fog `#c7dfe8`, warm lamps small |
| Sunset         | `#2e4a6b`, `#f2a27c`  | `#ffb07a`, 7°                 | cool                       | `clouds: 0.6`                   |
| Night          | near black, dark blue | pale blue, as the moon        | low                        | `stars: 0.8`                    |

The names are `skyTopColor`, `skyHorizonColor`, `sunColor`, `sunElevation`, `sunIntensity`, `ambientSkyColor`, `ambientGroundColor`,
`ambientIntensity`, `exposure`, `shadowSoftness`, `fogColor`. `sunAzimuth: 0` lights from +Z and 90 from +X, in degrees.

- A bright cartoon morning has no fog, a strong blue sky and much cool fill. Morning doesn't mean mist.
- An amber sun on beige ground is an afternoon, whatever its height. Judge the picture, not the numbers.
- A lamp needs both: a glowing surface in the model and a `point` light just outside its glass, about
  `{ color: "#ffba70", intensity: 12, distance: 6 }`. A glow alone lights nothing.
- Water: a bounded `rectangle` or `disc` with a `level` and `opacity` near 0.75. Look at its edge from the camera.
- A scanned sky (`hdriFile`, see the skill `polyhaven`) is for metal, glass and realistic shots. It moves the sun to its own; `rotation`
  turns both. Stylized scenes usually look better under a painted sky.

## Effects last

Start with `postprocessing: { enabled: true, ambientOcclusion: 0.5, aoRadius: 0.25, bloomStrength: 0.18, bloomThreshold: 1.1, vignette: 0.12 }`.
For depth of field pass the subject as `focusObjectId` to `set_playground_camera`, and not in a line-up. One kind of `particles` at most:
`fireflies`, `dust`, `embers` or `snow`, around the subject and not across a face. Smoke and sparks that ship are in
`guide { topic: "effects" }`.

If the subject gets lost, take fog, bloom or exposure down before you add light. If it feels noisy, remove an effect.

## Shots and films

`set_playground_camera { shot: { name, width, height } }` keeps a view under a name and leaves the scene's camera alone: one for each store
picture, one for the game's own camera. Retake it with `capture_playground { shot: "Gate" }` after any change.

A `film` in a shot makes it move; `guide { topic: "releases" }` has the form. `objects` play a clip of one `objectId` or of every
copy of a `modelId`, along a `path` if you give one; `turn: true` points the front along it. The eight frames that come back are the film:

- the subject fills a good part of each and faces the way it goes;
- for `loop: true` everything ends as it began: whole turns of `orbit`, a `closed` path, or one that starts and ends out of the picture.
  `seam.cause` names what jumps;
- effects loop with it when its length is a whole number of theirs.

Save it once with `capture_playground { shot, format: "webm" }`. Film a GIF at half the size.

## Figures in a still

A figure stands as it was built, arms out, until its object holds a moment of one of its clips:
`arrange_playground { updates: [{ objectId, pose: { clip: "wave", seconds: 0.9 } }] }`. `pose: null` lets go. What is attached to it goes
along, such as a lantern in its hand. Find the moment with `play_model_clips`, and give each figure of a crowd another. A `film` plays the clip instead.

## Before you show it

Is the sky the colour you say it is? Does the path lead somewhere, does everything touch the ground, can you find the subject in one second?
Say what you saw in the saved picture, link it, and name what is still weak.
