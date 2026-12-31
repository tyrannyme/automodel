# Animation

A script gives a model its clips with Flesh's `moving`: a pose at each second for a part, a bone or an expression. The
[guide](../guide/flesh.md) has the words, `character-animation` what to key in any clip, and `platformer-moveset` a
platformer hero's moves, with timings measured from the Super Mario 64 decompilation. This page says what the files hold and what
CatKit shows and checks.

## Jointed animation

Models built from rigid parts can have named clips, such as walk, hit
and die, that turn, move and scale the parts at their joints. Nothing is skinned:
each part keeps its shape and turns about its `.pivot`. A looping clip must end where it starts, or a whole turn
from it, as a windmill does.

In a GLB from Flesh a part that moves is one node. Models made with Blender have two in the pack, the mesh `Lid`
under the bone `Lid_joint`, and engines import them as a skeleton. A GLB that leaves the pack, in a
release, an export or the Godot check, has one node for each part, with the
transform it was modelled with: `mergeGlbParts` in `src/main/glb-parts.ts` merges the two and
rewrites the clips to match, so a game can play them or turn the node itself. A piece whose skeleton bends a mesh keeps its
joints, and so does its FBX copy. An FBX can also animate parts directly.

The GLB has one animation per clip, named after the clip, with
`extras.loop` recording whether it loops; glTF has no loop field. CatKit writes one FBX take per clip with its name and
duration, including clips on parts without an armature and clips that key only expressions. Each animation
stack has a custom boolean `loop` property. Set looping on import in programs that
ignore it. Unreal's importer reads only a file's first clip:
`catkit model export Crab --format fbx --for unreal --to out` writes one file per clip. Two parts with the same name keep distinct IDs. If a name collision would
make three.js animate the wrong part, the later part gets a suffix such as `_2`.

In the **Model** view, an animated model shows its clips at the bottom left. Click
one to play it: looping clips repeat, the others play once and hold their last
pose. **Rest** returns the parts to rest. A timeline under the clips plays and
pauses, scrubs with the time and frame number, steps frames (also ← and → while
the viewport has focus), plays at 0.1× to 2× and loops on demand. The clip's keys
are ticks on the scrubber; the frame rate is the slowest common rate its keys land
on. **Blend** crossfades the clip into another over 0.1–0.5 s with three.js's
`crossFadeTo`, as a game blends run into jump. By default the fade starts so the
first clip has just finished as it ends; **From** starts it at the current frame
instead, like an input mid-stride. The blend lasts until the second clip ends and
the fade is complete, and the fade is the hatched band on the scrubber. **Ghosts**
show see-through neutral copies of the model 2, 4 and 6 frames before (lighter)
and after (darker) the current one. They keep cutout textures' alpha and hidden
parts hidden, and the wireframe, the rig, the framing and Annotate's probe ignore
them. **Rig**, beside **Wireframe**, draws the model's bones as octahedral bones in front of it, each from its parent's joint to its own, and they
follow the clip. It is off for models without a chain of bones.
**Export WebM** (the clapperboard) records the timeline as a WebM video, VP9 where the
system can encode it, from the current view at the viewport's size and without
ghosts. Blends are included. Frames are encoded with WebCodecs through Mediabunny,
each at the clip's frame rate with its exact timestamp and every anti-aliasing
sample, so the video plays at 1× however long a frame takes to draw. A looping
timeline repeats whole cycles for at least 3 s, without the closing frame, so the
video loops cleanly; one that plays once holds its last pose for 0.5 s.
The timeline's time is its only state: each frame poses the model at it from
scratch, so scrubbing, stepping and playback agree. A new version of the model
picks up where the timeline was, and the speed carries over to other clips and
models. For a root-motion clip the timeline shows how far Root has travelled of the
clip's whole travel, and the clip's tooltip gives the travel. `play_model_clips` turns ghosts off and plays every clip in the
same viewport for the agent and returns one row of frames per clip from a fixed
front three-quarter camera in a neutral light, with measurements: how far parts move and
turn (a whole turn says 360°), the
lowest point relative to the ground at rest, how far a standard humanoid's Root
travels (`rootTravel`), and for loops how far the last pose is from the first, relative
to Root, so root motion is not a jump. Turns follow the rotations of each part and
its parents, so stretching a parent along one axis does not change the angle. Afterwards the viewport plays each clip once, looping ones twice,
for the person watching. Setting an animated model ready runs this playback first.
A clip that moves nothing, animates missing parts, jumps when it loops or takes a
part more than 2 cm below the ground keeps the model in progress. When the viewport
can't play the clips, such as with CatKit closed, the review is unavailable rather
than a revise: it records no verdict, says why and is marked `unplayed`. Clips must be
played before a model can be ready, so it stays in progress; the same holds when the review stops
earlier, such as a failed render. Only with `review.by` `off` does it become ready unplayed. A review
with `stills` (`catkit review start Crab --stills`) judges an animated model by its renders and plays
nothing, for a look before the clips are done or while the graphics card is busy. Defects count as in
any review; approval records nothing and leaves the status alone. Whoever reviews sees the frames beside the renders and judges
whether parts stay joined and each clip reads as its name.

## Skinned animation

A mesh that bends, such as a worm, a tail or a character with elbows and knees,
moves with bones instead, given to `moving` as `bones`. Flesh shares each point between the bones near it, at most
four, or as the script says with `.follow`. `.follow` also carries rigid parts, such as a hat or a weapon, on a bone.
The report counts the bones and names what no bone moves.

Skinned clips play in CatKit's viewport, `play_model_clips`, ready review,
the FBX copy and the Godot pack check like jointed ones. Those measure how far
bones move and turn, and how low the bent mesh reaches.

### The standard humanoid

Humanoid characters don't get bones of their own. `person(height, joints)` builds one skeleton to the character's
proportions: Root, Hips, Spine, Chest, Neck, Head, and Left/Right Shoulder, UpperArm, LowerArm, Hand,
UpperLeg, LowerLeg, Foot and Toes, 22 bones. These are the names and hierarchy Unity's
humanoid, VRM 1.0 and Godot's `SkeletonProfileHumanoid` share, checked against all
three ([sources](skill-sources.md)), without their optional UpperChest, eyes, jaw and
fingers; Root is Godot's, on the ground at the origin, deforming nothing. The rest pose
is a T-pose facing +Z, and every bone points exactly its
way (spine up, arms out, legs down, feet forward) whatever the proportions, so every
character's bones rest with the same rotations and one character's clip plays on
another as it is.

A model declares `acceptance.skeleton: "humanoid"`, and the automatic checks after
every build read the GLB's skin against the standard (`src/shared/humanoid.ts`):
missing or misnamed bones, a wrong parent, rest axes more than 2° off, the Left bones
on the right, Root off the origin, or joints off the T-pose (a limb's next joint more
than 15–25° off its bone, 60° for the foot's slope to the toes) are errors that gate
ready.

`reach` solves a leg or an arm for planted feet and held things, so a pack's clips can live in one pack module that fits a
tall adult and a chibi alike. The fixtures `humanoid-adult.glb` and `humanoid-chibi.glb` are two such characters.

**Root motion** is ordinary animation of the Root bone, which glTF and FBX both carry.
A looping clip may end with Root somewhere else (only on the standard humanoid; on any
other skeleton it is still an error). Everything that measures
clips compares a loop's poses relative to Root and reports how far Root travels;
releases record it.

## Imported rigs

A character that arrives rigged, such as a Mixamo or Tripo GLB, keeps its armature, weights and clips.
`moving(model, { clips })` keys its bones by their own names, replaces a clip of the same name or takes one out, and
leaves the rest as it was. To give a figure other bones, pass `bones`: Flesh binds the shapes to them again, and `notes` name the
clips that no longer fit. Model checks measure a skinned
mesh where its joints carry it, as glTF does, so a centimetre armature under a
0.01 scale measures in metres.

## Facial expressions

A character that blinks, talks or emotes has named expressions: morph targets a game
sets to any weight, mixes and keys in clips. `expression` lays a painted patch on a head that opens and shuts, `.morph` bends
a modelled one, and the `characters` skill says when to use which.

The WebGPU path tracer builds its BVH from a geometry's own vertices and ignores morph
targets, so a posed expression would go back to the rest shape once the traced image took
over. `posedGeometry` in `src/renderer/viewport-path-tracing.ts` traces a mesh with an
expression on as a copy with its weights baked in.

The create and refine report lists the expressions, the vertices each moves and how far.
`inspect_model` with `view: "expressions"` draws the rest pose and each
expression at full weight, up to eight, from one camera on where they move, and a ready
review gets that sheet too. In the **Model** view a row of chips above the clips turns each
expression on or off, and they mix; playing a clip clears them. `play_model_clips` and the
Godot pack check count a clip that only keys expressions as moving, by its highest weight,
and the check fails an FBX copy that loses them. Releases list a piece's expressions in
`manifest.json` and `README.txt`.
