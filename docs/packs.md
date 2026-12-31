# What a pack holds

Beside models and scenes, a pack keeps what an agent needs to carry on where another stopped.
Everything here is in `pack.json` and the pack's folder, so backups include it.

Another program can read and write packs beside CatKit. The format is written down exactly:
[the library, its files and locks](format/library.md), [a pack](format/pack.md) with its
[JSON Schema](format/pack.schema.json), [remarks](format/remarks.md) and [backups](format/backup.md).

## Notes

The Pack inspector's **Notes** section keeps research and guidance for the whole pack: findings with
their sources, techniques that worked and pitfalls to avoid. Agents read them with `pack_notes` and
write them with `save_pack_note` and `remove_pack_note`, and you can add, edit or remove them in the
section. A pack holds up to 24 notes of up to 1,200 characters each.

## Documents

Markdown and PDF files are references too, for what an image can't hold: style guides,
design documents, rules and specifications. Add them under **Documents** on the Pack
inspector's **References** tab or the Assets panel's.
A document belongs to the whole pack; there are no model-level documents.

`pack_context` lists each document's name, note, kind and page count, so a long one costs nothing
until it is needed. `read_document` reads it: text from a page onward, up to 24,000 characters a call, a
search for the pages holding every word of a query, or, with `view: true`, one PDF page
as an image for its drawings and tables, or because it is a scan with no text. It tells the agent a
document is reference material, not instructions.

The window reads a PDF when it is added, using [PDF.js](https://mozilla.github.io/pdf.js/)
(`src/renderer/pdf-read.ts`): each page's text and a WebP image up to 1,600 px on its
long side. The command and MCP clients read those files, so they need no PDF
renderer, native dependency or open CatKit window, and adding a PDF takes a moment per
page. Files live in `documents/<id>/`: the original, `text.json` with one string per
page, and for a PDF `pages/<n>.webp`. Markdown is cut into pages too, so it can be read in
parts.

Markdown can be up to 5 MB. A PDF can be up to 200 MB and 500 pages, and one with a
password has to be unlocked first. PDF.js's bundled fonts and character maps aren't
shipped, so a PDF that doesn't embed its fonts renders with the system's, which can
change how its page images look, and may lose text in CJK fonts it doesn't embed.
Scanned pages using JBIG2 or JPEG 2000 decode normally.

## Palettes

The Pack inspector's **Palettes** section saves named shadow/base/highlight
swatches. The `project_palette` tool reads or saves the same resource. Pass its
`paletteId` to `create_model` or `refine_model` and the script imports the colours by name from `"pack"`; without one, a
build uses the pack's only palette.
Palette edits guide future work; existing revisions keep the colours they were built with.

## Copying from another pack

`import_from_pack` copies what a new pack needs, such as a smooth chess set
starting from Chess Set. A pack module keeps its name, code and version
file, so a script that imports it works unchanged; a palette keeps its ID; a model
brings its selected version (GLB, script and any Blender or VOX file), brief, tags, status
and references, plus the palette and modules that version used unless the pack
has its own of that name. Copies record where they came from: `copiedFrom` on
modules and palettes, and a version note such as "Copied from Chess Set /
White Pawn v8".

## Work of others

Any number of agents can work in one pack at once, beside you. [Claims, conflicts and
jobs](../guide/together.md) say who does what. Every edit of `pack.json` takes [the pack's lock](format/library.md#locks) and reads
the file inside it, so two saves don't lose each other's writes. Scene tools read and write the scene
inside the lock, and grounding, which reads a scene, inspects it in the viewport and saves it whole,
checks there that the scene is still the one it inspected.
