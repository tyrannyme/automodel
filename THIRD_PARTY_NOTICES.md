# Third-party notices

Automodel itself is under the [MIT license](LICENSE). This file covers what this repository holds from others.

## Code

- **Graphics.** Parts of `automodel/pkg/stage/` follow three.js and three-gpu-pathtracer. Their notices are in
  [THIRD_PARTY.md](automodel/pkg/stage/THIRD_PARTY.md).
- **WebP.** `automodel/vendor/webp/` holds the encoder of [libwebp](https://chromium.googlesource.com/webm/libwebp), under its
  [license](automodel/vendor/webp/COPYING) and [patent grant](automodel/vendor/webp/PATENTS).
- **Parts of `guide/`** condense guidance from [vgpu's Blender skill](https://github.com/vercel-labs/vgpu). MIT, Copyright (c)
  2025 Vercel, Inc.; the text is [below](#mit). Other sources the skills were written from, without copying, are in
  [docs/skill-sources.md](docs/skill-sources.md).

The packages also hold the [Flesh](https://github.com/tyrannyme/flesh) helper, wgpu-native and, on Windows, the libraries that the
helper needs. Their notices are in the folders `licenses`, `out/notices` and `out/win-notices` of each package.

## Fonts

- **Instrument Sans**, in `automodel/window/fonts/`, `automodel/pkg/look/fonts/` and `site/public/fonts/`. Copyright 2022 The
  Instrument Sans Project Authors, SIL Open Font License 1.1; [the license](automodel/window/fonts/OFL.txt) is beside them.
  The name on the website, `site/public/art/v1/name.bin`, is made from it.
- **DM Mono**, in `site/public/fonts/`. SIL Open Font License 1.1; [the license](site/public/fonts/licenses/dm-mono-OFL.txt) is
  beside it.

## Models and pictures

- **`fixtures/tree.glb`, `cart.glb`, `lantern.glb`, `rock-large.glb`** and the `cart`, `tree` and `chair` studies in
  `fixtures/studies/`: from Kenney's [Fantasy Town](https://kenney.nl/assets/fantasy-town-kit),
  [Nature](https://kenney.nl/assets/nature-kit) and [Furniture](https://kenney.nl/assets/furniture-kit) kits. CC0-1.0; their
  licenses are beside them, and `fixtures/studies/provenance.json` lists each file.
- The other fixtures and studies were made with Automodel and are under its license.

Not in here, but downloaded on request: the CC0 reference library ([docs/reference-library.txt](docs/reference-library.txt)) and
[Poly Haven](https://polyhaven.com)'s assets (CC0).

## MIT

```text
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
