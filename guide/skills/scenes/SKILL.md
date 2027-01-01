---
name: scenes
description: Arrange models, ground, light, sky and camera into a scene, and take pictures or films of it. Read it for line-ups, store pictures, demo places and animated shots.
---

# Scenes

Choose one subject, one time of day and one angle before anything else. A **line-up** wants plain ground, even light and every
model whole. A **place** wants depth and a story.

Positions are metres with Y up, as in scripts; rotations are degrees. Name the `scene`: without it you change the pack's first, maybe
not the one the person looks at. `scene_create` makes or copies one for each purpose.

## The round

1. `scene_show { scene, picture: true }` shows the picture, the IDs, each object's real bounds and the camera. Place things from bounds, not from memory.
2. `scene_arrange` changes the scene. It returns no picture.
3. `scene_ground` with the `objects` that stand on the ground returns one. Leave out what floats, hangs or is stacked.
   Do it again after any change to terrain, turn or scale.
4. `scene_camera` frames it, and returns one too. `frame` fits the objects you name.
5. Say the largest fault you see and change the one or two things that cause it. Then look again.
6. `scene_capture` at the final size, with the light traced. Another shape of picture crops differently, so look at that
   file too.

`scene_arrange` in short:

- `arrays` repeat a model in a `row`, `grid` or `circle`, with a little `jitter: { position: 0.2 }` for crops or rubble; `align` and `distribute`
  line up what is there. Don't type fifty positions.
- `groups` name what belongs together, a stall and its crates. Move, turn or hide it as one.
- `colors` on an object gives that copy other colours. `scene_show { include: ["colors"] }` lists the names. After
  `finish` that is one, `Paint`, and tints the whole model. For a team's colour on one part, give that part a named `material` in the script.
- Lift what stands on ground tiles by 0.01 m. Two faces at the same height flicker, and `fit` says so.
- `attach`, `chain`, `spots` and ground `map`s are in `guide { topic: "kits" }`.
- `look` has the background, sky, floor, sun, fill, fog and `post`, and merges into what is there. A `preset` in it, such as
  `golden`, sets all of it but a scanned sky anew. `lights`, `terrain`, `water`, `particles` and `effects` replace what
  was there: send all of them to change one.

## Compose a place

- The subject and what is going on there come first. Then a path that leads to it, a few low things near the camera's edges, taller,
  quieter shapes behind. Near, middle and far must read before you add fog or blur.
- Clusters with gaps, uneven in height and spacing. A straight row of equal copies is a shop shelf.
- Check it against the brief's nouns. A roadside needs a road. If scenery is missing, build it as a model: light can't replace it.
- Camera at eye or working height, `fov: 35`, from three quarters. `frame: "all"` leaves the subject small.
- A base for a small world: `terrain: { shape: "rectangle", width: 16, depth: 12, thickness: 0.4, center: [0, 0], topColor: "#8f9f6a", sideColor: "#7a6249", hills: { height: 0.35, scale: 5, seed: 7 } }`
  in quiet colours. Leave out `hills` where pieces must meet. Show its edge only for a deliberate diorama.

A **line-up or product shot**: `look: { preset: "studio" }`, a `background` the subject stands out from, a clear gap around every
outline, no effects. `projection: "orthographic"` for a catalogue.

## Light and sky

Take the light from the place and hour in the pack's style. A `preset` is a whole mood, by the name the person has for it in the window:

| `preset`    | Its light                                   | For                          |
| ----------- | ------------------------------------------- | ---------------------------- |
| `studio`    | White light, dark plain ground, no sky      | Line-ups and product shots   |
| `morning`   | Cool sun at 26°, blue sky, thin haze        | Fresh, clear places          |
| `golden`    | Low amber sun, soft shadows, warm haze      | Friendly afternoons          |
| `sunset`    | Sun at 7°, dark blue above orange           | Drama and long shadows       |
| `mist`      | Pale and even, very soft shadows, thick fog | Quiet woods, water, distance |
| `moonlight` | Pale blue, stars, little fill               | Night: add small warm lamps  |

Start from the nearest one and change what the picture asks for in the same call: `look: { preset: "golden", sun: { azimuth: 40 },
fog: { density: 0.006 } }`. `softness` of the sun is that of its shadows, and `azimuth: 0` lights from +Z and 90 from +X. `exposure` is for
the whole picture. A preset leaves the sky, `post` and a floor color you chose as they are; only `studio` brings its own floor.

- A bright cartoon morning has `fog: { density: 0 }`, a strong blue sky and much cool fill. Morning doesn't mean mist.
- An amber sun on beige ground is an afternoon, whatever its height. Judge the picture, not the numbers.
- A lamp needs both: a glowing surface in the model and a `point` light just outside its glass, about
  `{ name: "Lantern", type: "point", position: [1, 2, 0], color: "#ffba70", intensity: 12, distance: 6 }`. A glow alone lights nothing.
- Water: a bounded `rectangle` or `disc` with a `level` and `opacity` near 0.75. Look at its edge from the camera.
- A scanned sky (`look: { sky: { id: "Its name" } }`, see the skill `polyhaven`) is for metal, glass and realistic shots. It moves the sun to its own; `rotation`
  turns both. Stylized scenes usually look better under a painted sky.

## Effects last

Start with `look: { post: { enabled: true, ambientOcclusion: 0.5, aoRadius: 0.25, bloomStrength: 0.18, bloomThreshold: 1.1, vignette: 0.12 } }`.
For depth of field pass the subject as `focus` to `scene_camera`, and not in a line-up. One kind of `particles` at most:
`fireflies`, `dust`, `embers` or `snow`, around the subject and not across a face. Smoke and sparks that ship are in
`guide { topic: "effects" }`.

If the subject gets lost, take fog, bloom or exposure down before you add light. If it feels noisy, remove an effect.

## Shots and films

`scene_shot { scene, name, width, height }` keeps a view under a name and leaves the scene's camera alone: one for each store
picture, one for the game's own camera. Retake it with `scene_capture { shot: "Gate" }` after any change.

A `film` in a shot makes it move; `guide { topic: "releases" }` has the form. `objects` play a clip of one `object` or of every
copy of a `model`, along a `path` if you give one; `turn: true` points the front along it. The eight frames that come back are the film:

- the subject fills a good part of each and faces the way it goes;
- for `loop: true` everything ends as it began: whole turns of `orbit`, a `closed` path, or one that starts and ends out of the picture.
  `seam.cause` names what jumps;
- effects loop with it when its length is a whole number of theirs.

Save it once with `scene_capture { shot, format: "webm" }`. Film a GIF at half the size.
The file looks like those eight frames. `traced: true` gives a film the light of a finished picture and takes far longer: only for the last one,
when `scene_capture` of the same shot shows that it is worth it.

## Figures in a still

A figure stands as it was built, arms out, until its object holds a moment of one of its clips:
`scene_arrange { change: [{ object, pose: { clip: "wave", seconds: 0.9 } }] }`. `pose: null` lets go. What is attached to it goes
along, such as a lantern in its hand. Find the moment with `model_play`, and give each figure of a crowd another. A `film` plays the clip instead.

## Before you show it

Is the sky the colour you say it is? Does the path lead somewhere, does everything touch the ground, can you find the subject in one second?
Say what you saw in the saved picture, link it, and name what is still weak.
