import { defineTool } from "../lib/define-tool.ts";
import { z } from "zod";
import {
  getPack,
  maxPackModuleLength,
  readPackModules,
  removePackModule,
  savePackModule,
} from "../../main/store.ts";
import { checkModuleName, moduleVersion, packModuleName } from "../../shared/pack.ts";
import { importerList, lineCount, moduleImporters, moduleSummary } from "../lib/pack-modules.ts";
import { compileModule } from "../lib/flesh-job.ts";
import { isPython, isPythonFile, pythonRefused } from "../../shared/script-language.ts";
import { applyScriptEdits, packModuleTarget, scriptEditSchema } from "../lib/script-edits.ts";
import { badInput, notFound } from "../../shared/errors.ts";

export default defineTool({
  inputSchema: z.object({
    packId: z.string().uuid(),
    name: z
      .string()
      .regex(packModuleName)
      .describe('As imported: chess_pieces for `import { knight } from "chess_pieces"`.'),
    code: z
      .string()
      .min(1)
      .max(maxPackModuleLength)
      .nullish()
      .describe(
        "The module's whole source; start it with a one-line comment saying what it is for. Null when sending edits or remove.",
      ),
    edits: z
      .array(scriptEditSchema)
      .min(1)
      .max(40)
      .nullish()
      .describe(
        "Replacements applied in order to the module's current source, each to the result of the ones before. Null when sending code or remove.",
      ),
    expectedVersion: z
      .string()
      .nullish()
      .describe(
        "The version you read. If the module changed since, the call fails instead of overwriting it.",
      ),
    remove: z
      .boolean()
      .nullish()
      .describe(
        "True to remove the module from the pack. Revisions built with it keep their copy.",
      ),
  }),
  async execute({ packId, name, code, edits, remove, expectedVersion }, { abortSignal }) {
    if ([code, edits, remove || null].filter((value) => value != null).length !== 1)
      throw badInput("Send exactly one of code, edits or remove: true.");
    const exists = getPack(packId).modules?.some((item) => item.name === name);
    if (remove) {
      if (!exists) throw notFound(`Module ${name} not found.`);
      const importers = moduleImporters(getPack(packId), name);
      removePackModule(packId, name);
      return {
        name,
        removed: true,
        ...(importers.length
          ? {
              ...importerList(importers, 20),
              next: "These models' scripts still import it, so they fail on their next rerun until edited.",
            }
          : {}),
      };
    }
    if (edits && !exists)
      throw notFound(`Module ${name} does not exist yet. Send code to create it.`);
    const modules = readPackModules(packId);
    const current = edits && modules[name]!;
    const source = edits ? applyScriptEdits(current!.code, edits, packModuleTarget(name)) : code!;
    if (isPython(source)) throw pythonRefused("This module");
    checkModuleName(name);
    if (modules[name] && isPythonFile(modules[name].path))
      throw badInput(
        `Module ${name} is Python, which models made with it keep. Save the TypeScript one under another name.`,
      );
    await compileModule(
      name,
      { ...modules, [name]: { path: `${name}.ts`, code: source } },
      abortSignal,
    );
    const saved = savePackModule(
      packId,
      name,
      source,
      expectedVersion ?? (current ? moduleVersion(current.path) : undefined),
    );
    const importers = moduleImporters(getPack(packId), name);
    const outdated = importers.some((item) => item.outdated);
    const appended = importers.some((item) => item.appended);
    return {
      name,
      version: moduleVersion(saved.path),
      created: !exists,
      summary: moduleSummary(source),
      lines: lineCount(source),
      ...importerList(importers, 20),
      ...(importers.length > 20 && {
        allImporters: `pack_context with module: "${name}" lists all ${importers.length}.`,
      }),
      ...(importers.length
        ? {
            next: [
              "No model was rebuilt.",
              outdated &&
                "Rerun each outdated model with refine_model edits: [] (or edits to its own script) and review its preview.",
              appended &&
                "Models marked appended were built with a version this one only adds new top-level code after: their scripts call the same code unless the added code changes state on import (a registry or setting their functions read). Check whether each needs rerunning.",
            ]
              .filter(Boolean)
              .join(" "),
          }
        : {}),
    };
  },
});
