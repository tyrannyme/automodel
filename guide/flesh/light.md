# Light models: phones, crowds and things a few centimetres long

## For a phone, or hundreds on screen

What costs time is draws, then textures, then triangles. `model_complexity` counts all three for a
model: `primitivePasses` is the draws, `images` the textures, `heaviestParts` where the triangles
are.

- **Write the limit down first.** Give each model a `triangleBudget` in its plan: around 100 to 500
  for what appears by the dozen, 500 to 1,500 for a prop, 2,000 to 5,000 for a character or a
  vehicle. Every build is then held to it. What the person or their engine asks for comes first.

- **No texture where flat colour is enough.** `.color()` without `finish` makes no picture: the colour
  is the material's or the points'. A material with a name of its own is one more draw, so let parts
  share one. `finish({ … }, wear, { size: 256 })` makes a small picture for a small prop.

- **One object for each part that moves**, and the rest joined: a part is a draw of its own.
- **Spend triangles on the outline.** Nothing under a pixel or two on screen needs geometry: paint
  it or leave it out. Leave out faces nobody sees, such as the underside of a fixed prop.

- **Count the round things.** 6 or 8 sides for a `drum`, `rod`, `tube` or `lathe`, and fewer points
  along a `tube` where it runs straight. `.round(radius, 1)`, and only on edges that show.

- **Flat colour needs no painted texture.** Where you do paint, 256 or 512 pixels are enough for a
  prop that fills a quarter of a phone's screen. `read_textures` shows each texture by itself with
  its size, and writes them where you say with `to`.

Look at it as it will be seen: `heaviestParts` says where the triangles went, the thumbnail in
`blender_inspect_model { view: "review" }` shows whether it still reads when small, and a scene with
the camera at the game's distance settles it.

## Things a few centimetres long

Rings, coins, keys, game pieces: model them at their real size, in metres. A ring is 0.021 across.
An engine that wants them larger can scale them, and beside other models the size is right.

- Declare the size in the plan, such as `acceptance: { size: { height: 0.024 } }`. It is measured
  on every build, and the pack check then takes the size as meant.

- Every length in a script is in metres: `.round(0.0004)` on a stone of 0.005. 5 to 15% of the
  thinnest side works well.

- Keep parts that touch 0.0001 or more into each other, and surfaces that lie on others at least
  0.0002 above, or they flicker.
- A scene's floor lies 2 cm below zero. Stand small things on it with `ground_playground`, and bring
  the camera to them with `set_playground_camera { frameAll: true }`.
