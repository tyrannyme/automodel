import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { previewSavedRevision } from "../lib/model-preview.ts";
import type { GeometryReport } from "../lib/geometry-report.ts";
import { exportFbx } from "../../main/model-convert.ts";
import {
  addModelReference,
  addReference,
  editModels,
  getPack,
  importConverted,
  importModel,
  polyHavenRecord,
  readModelBytes,
  readRevisionBlendBytes,
  readRevisionVoxBytes,
} from "../../main/store.ts";
import { CatkitError } from "../../shared/errors.ts";
import { releaseGlb } from "../../main/glb-compact.ts";
import { glbClips } from "../../shared/glb-clips.ts";
import { inspectGlbComplexity } from "../../shared/glb-complexity.ts";
import { selectedRevision } from "../../shared/pack.ts";
import { releaseSlug } from "../../shared/project-exports.ts";
import { existingFile, failsChecks, operation, type Output, refuseExisting } from "../operation.ts";
import { writeWhole } from "../../main/whole-file.ts";

const packId = z.string().uuid();
const adds = { destructiveHint: false };

/** An imported file comes with no report of a script's; what we return is read from its GLB. */
const unmeasured: GeometryReport = {
  coordinateSystem: "",
  meshCount: 0,
  vertices: 0,
  triangles: 0,
  bounds: { min: [], max: [], size: [] },
  objects: [],
  materials: [],
  warnings: [],
};

/** "old_barrel-2.glb" as a model's name: "Old barrel 2". */
const nameFromFile = (file: string) => {
  const words = path.parse(file).name.replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const imageTypes: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

export const fileOperations = [
  operation({
    name: "import_models",
    summary: "Import GLB, glTF, FBX or VOX files as models",
    description:
      "Import GLB, glTF, FBX or VOX files, each as a new model, or one file as a new version of modelId. One file returns checks and a preview; several return one line each.",
    kind: "model",
    listed: true,
    cli: { path: "model import", positional: ["files"] },
    input: z.object({
      packId,
      files: z.array(z.string().min(1)).min(1).max(100),
      modelId: z.string().uuid().optional().describe("Add one file to this model instead."),
      name: z.string().min(1).max(120).optional().describe("For one file; else its file name."),
      folder: z.string().max(240).optional().describe("Folder in the pack for new models."),
    }),
    async run({ packId, files, modelId, name, folder }, { path: resolve, signal, progress }) {
      if (files.length > 1 && (modelId || name))
        throw new CatkitError("bad_input", "modelId and name go with one file, not several.");
      const importOne = async (given: string) => {
        const file = existingFile(resolve(given));
        const called = name ?? nameFromFile(file);
        const kind = path.extname(file).toLowerCase();
        let model: string;
        const before = new Set(getPack(packId).models.map(({ id }) => id));
        if (kind === ".glb") {
          const pack = importModel(
            packId,
            modelId ?? null,
            called,
            (await fs.promises.readFile(file)).toString("base64"),
          );
          model = modelId ?? pack.models.findLast(({ id }) => !before.has(id))!.id;
        } else if ([".fbx", ".gltf", ".vox"].includes(kind)) {
          const { pack } = await importConverted(packId, modelId ?? null, called, file);
          model = modelId ?? pack.models.findLast(({ id }) => !before.has(id))!.id;
        } else
          throw new CatkitError(
            "bad_input",
            `CatKit can't import ${path.basename(file)}.`,
            kind === ".blend"
              ? "Open it in Blender and export a GLB: File > Export > glTF 2.0."
              : "Use a .glb, .gltf, .fbx or .vox file.",
          );
        if (folder && !modelId) editModels(packId, [{ modelIds: [model], folder }]);
        const saved = getPack(packId).models.find(({ id }) => id === model)!;
        return { modelId: model, revisionId: saved.selectedRevisionId!, name: saved.name };
      };
      if (files.length > 1) {
        const models: { file: string; error?: string }[] = [];
        for (const file of files) {
          models.push(
            await importOne(file).then(
              (saved) => ({ file, ...saved }),
              (cause: unknown) => {
                signal.throwIfAborted();
                return { file, error: cause instanceof Error ? cause.message : String(cause) };
              },
            ),
          );
          progress(models.length, files.length, path.basename(file));
        }
        return { passed: !models.some(({ error }) => error), data: { models } };
      }
      const saved = await importOne(files[0]!);
      const bytes = readModelBytes(packId, saved.modelId);
      const { triangles, uniqueMaterials, dimensions } = inspectGlbComplexity(bytes);
      const { previewBase64, checks, previewError } = await previewSavedRevision({
        packId,
        modelId: saved.modelId,
        model: bytes,
        report: unmeasured,
        enabled: true,
        abortSignal: signal,
      });
      return {
        passed: !failsChecks({ checks }),
        data: {
          ...saved,
          triangles,
          materials: uniqueMaterials,
          ...(dimensions && { size: dimensions.map((value) => +value.toFixed(3)) }),
          checks,
          ...(previewError && { previewError }),
        },
        ...(previewBase64 && {
          images: [{ bytes: Buffer.from(previewBase64, "base64"), mimeType: "image/png" }],
        }),
      } satisfies Output;
    },
  }),
  operation({
    name: "export_models",
    summary: "Write models to GLB or FBX files, or the Blender or VOX file a version has",
    description:
      "Write models' selected versions to files in a folder. A file is named after its model in lower case with hyphens: Market stall becomes market-stall.glb. blend and vox write the file a version has, if it has one. for: unreal writes an FBX per clip, such as market-stall-open.fbx. A release is build_release.",
    kind: "model",
    listed: true,
    annotations: { readOnlyHint: false },
    cli: { path: "model export", positional: ["models"] },
    input: z.object({
      packId,
      models: z.array(z.string().uuid()).min(1).max(500),
      to: z.string().min(1).describe("Folder, or for one model a file with the format's ending."),
      format: z.enum(["glb", "fbx", "blend", "vox"]).default("glb"),
      for: z
        .enum(["unreal"])
        .optional()
        .describe("With fbx: a file per clip, as Unreal reads only a file's first."),
      overwrite: z.boolean().default(false).describe("Replace files that are there."),
    }),
    targets: () => [],
    async run(
      { packId, models, to, format, for: engine, overwrite },
      { path: resolve, signal, progress },
    ) {
      const pack = getPack(packId);
      const unreal = engine === "unreal";
      if (unreal && format !== "fbx")
        throw new CatkitError("bad_input", "Unreal's files are FBX.", 'Add format: "fbx".');
      const single = models.length === 1 && path.extname(to).toLowerCase() === `.${format}`;
      const used = new Set<string>();
      const files: {
        model: string;
        file?: string;
        clip?: string;
        releaseBytes?: number;
        releaseError?: string;
        leftOut?: string[];
        error?: string;
      }[] = [];
      for (const id of models) {
        signal.throwIfAborted();
        const model = pack.models.find((item) => item.id === id)!;
        const revision = selectedRevision(model);
        if (files.length) progress(files.length, models.length, files.at(-1)!.model);
        if (!revision) {
          files.push({ model: model.name, error: "It has no version yet." });
          continue;
        }
        const slug = releaseSlug(model.name);
        let stem = slug;
        for (let again = 2; used.has(stem); again += 1) stem = `${slug}-${again}`;
        used.add(stem);
        const file = single ? resolve(to) : path.join(resolve(to), `${stem}.${format}`);
        refuseExisting(file, overwrite);
        try {
          if (format === "glb") {
            const source = readModelBytes(packId, id);
            // The file name can have a suffix here. Its scene keeps the release name.
            let bytes: Uint8Array;
            let releaseError: string | undefined;
            try {
              bytes = releaseGlb(
                source,
                slug,
                model.collision,
                !!model.acceptance?.edges,
                pack.keepPartNames,
              ).bytes;
            } catch (cause) {
              // A failure fitting collision must still leave the model exportable.
              bytes = releaseGlb(source, slug, "none", false, pack.keepPartNames).bytes;
              releaseError = cause instanceof Error ? cause.message : String(cause);
            }
            writeWhole(file, bytes, { overwrite });
            files.push({
              model: model.name,
              file,
              ...(releaseError === undefined ? { releaseBytes: bytes.length } : { releaseError }),
            });
            await new Promise(setImmediate);
            continue;
          }
          let leftOut: string[] = [];
          if (format === "fbx") {
            const glb = readModelBytes(packId, id);
            const names = unreal ? [...new Set(glbClips(glb).map(({ name }) => name))] : [];
            if (names.length) {
              const taken = new Set<string>();
              const clips = names.map((clip) => {
                const start = `${file.slice(0, -".fbx".length)}-${releaseSlug(clip)}`;
                let name = start;
                for (let again = 2; taken.has(name); again += 1) name = `${start}-${again}`;
                taken.add(name);
                return { clip, file: `${name}.fbx` };
              });
              for (const { file } of clips) refuseExisting(file, overwrite);
              for (const { clip, file } of clips) {
                signal.throwIfAborted();
                const made = await exportFbx(glb, model.name, file, { overwrite, unreal, clip });
                files.push({
                  model: model.name,
                  clip,
                  file,
                  ...(made.leftOut.length && { leftOut: made.leftOut }),
                });
                await new Promise(setImmediate);
              }
              continue;
            }
            ({ leftOut } = await exportFbx(glb, model.name, file, { overwrite, unreal }));
            await new Promise(setImmediate);
          } else {
            const bytes =
              format === "blend"
                ? revision.blendPath && readRevisionBlendBytes(packId, id, revision.id)
                : readRevisionVoxBytes(packId, id, revision.id);
            if (!bytes) throw new Error(`This version has no ${format} file.`);
            writeWhole(file, bytes, { overwrite });
          }
          files.push({ model: model.name, file, ...(leftOut.length && { leftOut }) });
        } catch (cause) {
          signal.throwIfAborted();
          files.push({
            model: model.name,
            error: cause instanceof Error ? cause.message : String(cause),
          });
        }
      }
      return { passed: !files.some(({ error }) => error), data: { files } };
    },
  }),
  operation({
    name: "add_references",
    summary: "Add image files as references for a pack or a model",
    description: "Add PNG, JPEG or WebP files as reference images of the pack, or of one model.",
    kind: "write",
    listed: true,
    annotations: adds,
    cli: { path: "reference add", positional: ["files"] },
    input: z.object({
      packId,
      files: z.array(z.string().min(1)).min(1).max(50),
      modelId: z.string().uuid().optional(),
      name: z.string().min(1).max(120).optional().describe("For one file; else its file name."),
      note: z.string().max(2000).default("").describe("What to take from it."),
    }),
    async run({ packId, files, modelId, name, note }, { path: resolve }) {
      const references: unknown[] = [];
      for (const given of files) {
        const file = existingFile(resolve(given));
        const type = imageTypes[path.extname(file).toLowerCase()];
        if (!type)
          throw new CatkitError(
            "bad_input",
            `${path.basename(file)} isn't a PNG, JPEG or WebP image.`,
          );
        const bytes = (await fs.promises.readFile(file)).toString("base64");
        const called = (files.length === 1 && name) || nameFromFile(file);
        const pack = modelId
          ? addModelReference(packId, modelId, called, bytes, type, note, polyHavenRecord(file))
          : addReference(packId, called, bytes, type, note, polyHavenRecord(file));
        const owner = modelId ? pack.models.find(({ id }) => id === modelId)! : pack;
        const added = owner.references.at(-1)!;
        references.push({ referenceId: added.id, name: added.name });
      }
      return { data: { references } };
    },
  }),
];
