# Modelling

Every model is made by a script for [Flesh](flesh.md), written by your agent or by you. The
[guide](../guide/flesh.md) teaches it, and its skills say what makes a good prop, character, plant or voxel model. This page
says what CatKit does around them.

## Surfaces

`finish` paints a model's grain, shade and wear into one picture set, so it is one material. A comic or
PS1 look has a word of its own, and `.paint` draws on a surface by place, not by UV. Colours the script takes from
`"pack"` are the project palette's, so a changed palette is used by the next build and never touches a saved version.

The playground lights models with an environment map made from its sky and
ground fill colours, so metal and gloss have something to reflect. Matte
surfaces are as bright as under a plain hemisphere fill. Review pictures have a grey
backdrop, one sun and a soft sky, so lit faces show close to their palette colour.

## Importing models

GLB imports must include their textures and buffers. FBX imports are converted to
GLB revisions. Textures in the FBX's folder or
below it, or embedded in it, are carried over. One elsewhere is left out, even where the
FBX gives its path, so a file from someone else can't bring in a picture of yours. The
revision note lists those and any CatKit cannot find. A `.blend` can't be read: export a GLB from it. MagicaVoxel
`.vox` files convert the same way (see [Voxel models](#voxel-models)). Models can be dragged into the
playground.

A revision imported from a service such as Tripo keeps what it records about its making, its
`tripo` field included, and shows it in the version panel.

### FBX

CatKit reads binary and text FBX files from 6.1 through 7.7. It saves a GLB
in metres, with Y up and +Z forward. It triangulates polygons, keeps UV and colour sets and
uses the four largest weights at each skinned vertex. A material can use a PNG, JPEG or
WebP embedded in the file, beside it or below its folder. Missing pictures appear in the
revision note.

Takes that move parts or change expression weights become named clips. CatKit keeps the
key times and samples turns and curves at 120 Hz, so motion between keys can differ slightly
from the original. Bake constraints and complex animation layers into one layer per take
before exporting. The importer needs a mesh. It does not import cameras or lights as such.

## Voxel models

`voxels` builds a model from cubes on one grid; the `voxel-art` skill teaches it. Only faces that border empty
space are made, and `acceptance.voxelSize` has the checks treat a model as voxel art: every face must be axis-aligned and every
vertex on that grid, which catches parts built at another size.

`.vox` files import like FBX: drop one on CatKit or use **Import GLB, FBX or VOX…**. CatKit meshes it at 1/16 m per
voxel and keeps the file, which releases ship in `VOX/`. A model built by a script has none.
CatKit combines the first frame of each visible model into one mesh. It applies the scene's
translations and rotations, skips hidden layers and uses the built-in palette if the file
has none. The mesh is centred on its base. Matching faces merge, and each colour uses one
slot on a 256-pixel palette strip.

## PS1-style models

When the brief or request names the PS1, PSX or PlayStation, the review rubric judges
the model as PS1 art. It names each colour texture's size and whether it is
point-sampled, and treats crisp texels, dithered bands and faceting as the style.

## Foliage cards

Soft plants are flat cards with a picture of leaves, cut out at the alpha test. Flesh's `.card` makes them, and the
`foliage` skill says when they are right and how many to use. Their material is called `CatKit cards: <name>`, and that name is
how the checks, collision fitting and the material rule know them.

The automatic checks treat one object's cards as one mass: crossing, open,
double-sided planes are not floating parts, gaps or rims, while a crown that misses
its branches still floats and ivy laid in a wall still z-fights. They fail a cutout
material that exports as BLEND or single-sided, or whose texture shows everything or
nothing. Releases leave cards out of [collision](releases.md#collision), and an
[instance colour](interface.md#instance-colours) tints a cutout by its leaves' average.

Wind and sway are not authored: engines sway foliage in their own shaders, and glTF
has no engine-neutral way to carry it.

## Pack modules

A pack looks like a small codebase to the agent. Sets, kits and variants (a chess
set's colourways, a market's stalls, a modular wall kit) share one **pack module**,
TypeScript stored with the pack, and each model's script stays a few lines:

```ts
import { piece } from "chess_pieces";
export default piece("knight", "Ivory");
```

`pack_module` creates a module from `code`, changes it with the same exact
`oldText`/`newText` `edits` as model scripts, or removes it. Every version is an
immutable file, `modules/<name>/<version>.ts`, named by a hash of its text, and
the pack records the current one. A script imports the pack's current modules by name, and they may
import each other. Errors name the lines of the script and the module.

Before it saves a module, `pack_module` compiles it with the ones it imports, without running any. A mistake
there is refused in the words a build would use, and nothing is saved.

Each revision records the module versions its script imported, so it can be
reproduced, and backups carry every version. Saving a module rebuilds nothing:
`pack_module` and the `pack_context` index list the models whose selected revision
imports it, outdated ones first (the first 20, or 8 in the index, with counts;
`pack_context` with `module` lists them all). A model built with an older version
is marked `outdated`. It is `appended` when the current version only adds new declarations after the whole of
that one: such a model's script calls the same code, so the agent checks whether it needs rerunning.
`refine_model` with `edits: []` reruns a model's script unchanged, on the
current versions, and `build_models { module }` does so for every outdated model. A pack keeps up to 256 modules of up to
40,000 characters. `pack_context` with `module` returns one module's whole text. Releases contain no scripts.

A module written in Python, for models made with it, stays readable and is kept for those models. No script can
import it, and it can't be changed; write what you need of it as a TypeScript module with another name.

## Named spots

[Kit spots](../guide/kits.md#named-spots) are nodes without a shape, made with `socket`. In jointed models they stay
children of their part while its joint moves it. The model checks read the GLB at rest,
flag repeated or malformed socket names, transformed parents outside a hinge (a part that only has a point to turn around is one), scale and mirroring, and note spots more than half a model span outside its bounds. The release
manifest lists each piece's spots in model space, in metres and XYZW quaternions.
The FBX exporter turns each spot's local axes into the same frame. Check pack compares
the imported GLB and FBX mounts in Godot within 2 mm and half a degree.

## Ground tiles

[Ground tiles](../guide/kits.md#ground-tiles) use `acceptance.edges` and a square
X/Y grid. The pivot sits at the cell centre at level zero. The guide's `tile` makes a mesh from corner heights with
one colour per quad. Hand-built steps can have vertical faces. Each build checks border positions and
1/16 m alignment, then compares sides with the same name on the selected versions
in the pack, allowing reversal. Extra vertices can cause cracks even on a straight
side. Different edge materials or smooth normals give a note.
