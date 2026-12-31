import { defineTool } from "../lib/define-tool.ts";
import { z } from "zod";
import {
  addRevision,
  readModelBytes,
  readRevisionScript,
  readPackModules,
  getPack,
} from "../../main/store.ts";
import {
  selectedRevision,
  type ModelRevision,
  type PackModel,
  type ScriptBase,
} from "../../shared/pack.ts";
import { badInput, notFound, CatkitError } from "../../shared/errors.ts";
import { isPython, isPythonFile, pythonRefused } from "../../shared/script-language.ts";
import { polyHavenUses, referenceImages } from "../lib/pack-references.ts";
import { previewSavedRevision, revisionOutput } from "../lib/model-preview.ts";
import { buildPalette } from "../lib/build-palette.ts";
import { requireWorld } from "../lib/world-picture.ts";
import { FleshTimeoutError, runFleshJob } from "../lib/flesh-job.ts";
import { importedModules, moduleVersions } from "../lib/pack-modules.ts";
import { applyScriptEdits, scriptEditSchema, type ScriptEdit } from "../lib/script-edits.ts";
import { buildFields, scriptCode } from "./create_model.ts";

interface RefineJob {
  script: string;
  base: ScriptBase;
  /** The revision whose GLB the script changes; none for a script that builds the whole model. */
  changes?: ModelRevision;
  parent: ModelRevision;
}

/**
 * Patches the selected revision's script, or with no edits reruns it as it is, for pack modules
 * or acceptance that changed since. It runs where it first ran, so the result is reproducible.
 */
function editJob(
  packId: string,
  model: PackModel,
  selected: ModelRevision,
  edits: ScriptEdit[],
): RefineJob {
  const base = selected.scriptBase;
  if (!base || !selected.scriptPath)
    throw badInput(
      "The selected revision has no editable script: it was imported or saved without a script. Send code to change its GLB, or code with rebuild: true to replace it with a complete script that later edits can change.",
    );
  if (isPythonFile(selected.scriptPath)) throw pythonRefused(`The script of ${model.name}`);
  const saved = readRevisionScript(packId, model.id, selected.id);
  const script = edits.length ? applyScriptEdits(saved, edits) : saved;
  if (base === "empty") return { script, base, parent: selected };
  const changes = startOf(model, selected);
  return { script, base, changes, parent: changes };
}

/** The version whose finished GLB the selected one's script changes. */
function startOf(model: PackModel, selected: ModelRevision): ModelRevision {
  const start = model.revisions.find((item) => item.id === selected.parentRevisionId);
  if (!start)
    throw notFound(
      "The version whose GLB the selected version's script changes is gone, so nothing can run on it. Send code with rebuild: true, or select another version first.",
    );
  return start;
}

function codeJob(
  model: PackModel,
  selected: ModelRevision,
  code: string,
  rebuild: boolean,
): RefineJob {
  if (isPython(code)) throw pythonRefused();
  if (rebuild) return { script: code, base: "empty", parent: selected };
  // A script that changes a finished GLB makes way for another that starts from the same one.
  if (
    selected.scriptPath &&
    !isPythonFile(selected.scriptPath) &&
    selected.scriptBase === "parent"
  ) {
    const changes = startOf(model, selected);
    return { script: code, base: "parent", changes, parent: changes };
  }
  if (selected.scriptPath && !isPythonFile(selected.scriptPath))
    throw badInput(
      `${model.name} has a script, and the script is the model: there is nothing else to run more code on. Send edits with what changes in it, or code with rebuild: true and the whole new script. Nothing was run or saved.`,
    );
  return { script: code, base: "parent", changes: selected, parent: selected };
}

export default defineTool({
  inputSchema: z.object({
    ...buildFields,
    edits: z.array(scriptEditSchema).max(40).nullish(),
    code: scriptCode.nullish(),
    expectedSelectedRevisionId: z.string().uuid().nullish(),
    rebuild: z.boolean().nullish(),
  }),
  async execute(
    {
      packId,
      modelId,
      note,
      code,
      edits,
      rebuild,
      referenceIds,
      preview,
      world,
      paletteId,
      expectedSelectedRevisionId,
    },
    ctx,
  ) {
    if (world) requireWorld(packId);
    const pack = getPack(packId);
    const model = pack.models.find((item) => item.id === modelId);
    const previous = model && selectedRevision(model);
    if (!model || !previous)
      throw notFound(
        "This model has no selected revision to refine. If its first creation failed, correct the reported issue and use create_model for the same planned model. Otherwise select an existing revision first.",
      );
    const expected = expectedSelectedRevisionId ?? previous.id;
    if (previous.id !== expected)
      throw new CatkitError(
        "conflict",
        `${model.name} changed since: revision ${previous.id} is selected, not ${expected}. Nothing ran.`,
        "Read the model again with pack_context and repeat the change on its current revision.",
        { selectedRevisionId: previous.id, expected },
      );
    // Without new ones, a refine runs with the palette and references the revision was built with.
    const palette = buildPalette(pack, paletteId, previous.paletteId);
    const existing = new Set(
      [...pack.references, ...pack.models.flatMap((item) => item.references)].map(({ id }) => id),
    );
    const references = referenceIds.length
      ? referenceIds
      : (previous.referenceIds ?? []).filter((id) => existing.has(id));
    if ((code == null) === (edits == null))
      throw badInput(
        "Send exactly one of edits or code: edits change the selected revision's saved script, code is a new one.",
      );
    if (rebuild && !code)
      throw badInput("rebuild applies to code; edits already rerun the script.");
    const modules = readPackModules(packId);
    const job = code
      ? codeJob(model, previous, code, rebuild === true)
      : editJob(packId, model, previous, edits!);
    const started = performance.now();
    const result = await runFleshJob({
      name: model.name,
      code: job.script,
      ...(palette && { palette }),
      modules,
      references: referenceImages(packId, references),
      ...(job.changes && { change: readModelBytes(packId, modelId, job.changes.id) }),
      abortSignal: ctx.abortSignal,
    }).catch((cause: unknown) => {
      // A slow script isn't a broken one: its own message says what to do.
      if (code || cause instanceof FleshTimeoutError) throw cause;
      const said = cause instanceof Error ? cause.message : String(cause);
      throw new Error(
        edits!.length
          ? `The edited script failed; no revision was saved, so the selected revision's script is unchanged. Send corrected edits against it, or fix the pack module that failed. ${said}`
          : `The rerun failed; no revision was saved. If a pack module it imports is at fault, fix that with pack_module edits, then rerun. ${said}`,
        { cause },
      );
    });
    const took = Math.round(performance.now() - started);
    const used = importedModules(modules, result.report.modules);
    const updated = addRevision(packId, modelId, result.model, "flesh", note, {
      script: job.script,
      scriptBase: job.base,
      parentRevisionId: job.parent.id,
      ...(result.vox && { vox: result.vox }),
      modules: used,
      ...(palette ? { paletteId: palette.id } : {}),
      referenceIds: references,
      // What the changed GLB already holds of Poly Haven's stays in it.
      ...polyHavenUses(packId, references, job.changes?.polyhaven),
      expectedSelectedRevisionId: expected,
    });
    const saved = updated.models.find((item) => item.id === modelId)!;
    const inspection = await previewSavedRevision({
      packId,
      modelId,
      model: result.model,
      report: result.report,
      enabled: preview,
      world: world ?? preview,
      abortSignal: ctx.abortSignal,
    });
    return {
      modelId,
      revisionId: saved.selectedRevisionId,
      parentRevisionId: job.parent.id,
      ...(code ? {} : { editedRevisionId: previous.id }),
      scriptBase: job.base,
      ...(moduleVersions(used) && { modules: moduleVersions(used) }),
      note,
      status: saved.status,
      revisionCount: saved.revisions.length,
      ...inspection,
      timingMs: { flesh: took, ...inspection.timingMs },
    };
  },
  show: revisionOutput,
});
