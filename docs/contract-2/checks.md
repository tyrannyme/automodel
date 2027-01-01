# The automatic checks

What a model's `checks` say, after a build or import, in `model inspect`, and at the start of a review. They run on the saved GLB, at rest.

**Only what is in `errors` fails a model.** It is saved all the same, its `status` is `fail`, and a review returns the errors as `defects` with the verdict `revise`, without drawing or asking anybody. `notes` are often meant, and nothing waits for them.
What Flesh itself says about a script is neither: `geometry.notes` and `geometry.ideas` are advice, and are never counted here.

The measurements are those of Flesh's `facts`. Lengths are metres, with Y up and the front at +Z. Flesh's own have Z up and the front at −Y: a point `[x, y, z]` of them is `[x, z, -y]` here. **A model's radius** is half the diagonal of its bounds, and parts **touch** when they are closer than a hundredth of it.
`acceptance` is [what the builder declared](../format-2/pack.md#acceptance).

## Errors

| Check | It fails when |
| --- | --- |
| The file | The glTF validator finds errors |
| Floating | Parts touch neither the ground nor anything that is held by it, and aren't all in `separateParts`. The ground is the model's lowest point |
| Flicker | Faces of two materials or colours lie in the same plane, facing the same way, and share an area: an overlap in `facts` without `sameColor` and with 3 `samples` or more |
| Inside out | Faces of a closed part point inwards, and its material is single-sided. A part whose faces all do is right if it is in `inwardParts` |
| Cutouts | A material's texture has hard-edged holes but is `BLEND`. Or one of Flesh's cards, which its material's name tells, is single-sided, or its texture hides everything or nothing |
| Spots | A `socket_` node isn't an empty of a name of its own, has another scale than 1, is mirrored, or stands under a node that is moved and isn't a hinge |
| Triangles | More than the model's `triangleBudget`, or else the pack's, or else 25,000 |

And what `acceptance` asks for, if it does:

| Field | It fails when |
| --- | --- |
| `size` | A side is off by more than the tolerance |
| `maxMaterials` | There are more |
| `requiredParts` | No part, socket or empty has the name |
| `mustTouch` | A part with the first name touches none with the second, or a name fits no part |
| `mustNotIntersect` | Such parts cross |
| `voxelSize` | A triangle doesn't face along an axis, or a vertex is off the grid, counted from the model's lowest corner |
| `grid` | An axis isn't whole cells, within 2 mm, and at least one |
| `pivot` | The point is more than 1 cm from the origin, along an axis that isn't `any` |
| `skeleton` | The bones differ from [`person`](scripts.md)'s: their names, parents, axes or T-pose |
| `edges` | The tile has a vertex outside its border or a side that doesn't span it, or a side has other vertices or heights than one of the same name, in this tile or the pack's others |

## Notes

- Warnings of the glTF validator.
- An overlap with fewer than 3 `samples`, and one with `sameColor`.
- Faces that point inwards on a double-sided material, and an open surface whose faces disagree.
- **The base isn't at height 0**, above or below it, by more than a part may be away to touch, or the footprint's centre is more than 1 cm from the origin. Neither is said where there is a `pivot`. `pack check` counts both past 1 cm.
- A gap between two panels, but for `allowedGaps`, `separateParts` and whole voxels.
- Triangles without area, edges that join three faces or more, and parts with far more triangles than their share of the surface.
- Tile sides of one name with other materials or normals, spots far outside the model, and a name that a release changes.

Notes that a program has beyond these are its own. So are the words of all of them: an error names the parts and, where there is one, the place.

`unavailable`, with a `reason`, is for a model without errors where the measuring or the validator couldn't run. It isn't `pass`: such a model doesn't become ready.
