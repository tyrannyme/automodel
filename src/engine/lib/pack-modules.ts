import { readPackModuleVersion, readPackModules } from "../../main/store.ts";
import { isPythonFile } from "../../shared/script-language.ts";
import { moduleVersion, selectedRevision, type Pack } from "../../shared/pack.ts";

export const lineCount = (code: string) => code.replace(/\n$/, "").split("\n").length;

/** The first line of a module's docstring, or of its leading comment. */
export function moduleSummary(code: string): string {
  const docstring = /^(?:\s*#[^\n]*\n)*\s*[rRuU]?("""|''')([\s\S]*?)(?:\1|$)/.exec(code)?.[2];
  const comment = /^(?:\s*import\b[^;]*;)*\s*(?:\/\*\*?([\s\S]*?)\*\/|\/\/\s*(.+))/.exec(code);
  const text =
    comment?.[1]?.replace(/^\s*\*/gm, "") ??
    comment?.[2] ??
    docstring ??
    /^\s*#\s*(.+)/.exec(code)?.[1] ??
    "";
  const line =
    text
      .split("\n")
      .map((item) => item.trim())
      .find(Boolean) ?? "";
  return line.length > 160 ? `${line.slice(0, 160)}…` : line;
}

export interface ModuleImporter {
  modelId: string;
  name: string;
  /** Built with an earlier version whose code has since changed. */
  outdated?: true;
  /** Built with an earlier version that the current one only adds new top-level code after. */
  appended?: true;
}

/** The names a module declares or imports at column 0. */
function topLevelNames(code: string): Set<string> {
  const names = new Set<string>();
  const declared =
    /^(?:export\s+)?(?:async\s+)?(?:const|let|var|function\*?|class|type|interface)\s+([A-Za-z_$][\w$]*)/gm;
  for (const match of code.matchAll(declared)) names.add(match[1]!);
  for (const match of code.matchAll(/^import\s+(?:type\s+)?([^"']+?)\s+from\b/gm))
    for (const name of match[1]!.match(/[A-Za-z_$][\w$]*(?=\s*(?:[,}]|$))/g) ?? []) names.add(name);
  return names;
}

/**
 * Whether `now` only adds new top-level statements after the whole of `before`, which built a
 * model, so it is complete. A line that is indented, or starts with a bracket, a dot or an
 * operator, may go on with its last statement.
 */
export function onlyAppends(before: string, now: string): boolean {
  if (!before.endsWith("\n") || !now.startsWith(before) || now === before) return false;
  const added = now.slice(before.length);
  const first = added.split("\n").find((line) => line.trim() && !line.trimStart().startsWith("//"));
  if (first === undefined) return true;
  if (/^(?:[\s)\]}([.,?:+\-*%&|^=<>`]|\/(?![/*])|(?:else|catch|finally|as|in)\b)/.test(first))
    return false;
  const defined = topLevelNames(before);
  return ![...topLevelNames(added)].some((item) => defined.has(item));
}

/**
 * Models whose selected revision imported the module. Saving a module rebuilds
 * nothing, so `outdated` marks the ones built with an earlier version. When the
 * current version only adds new top-level code after that one (onlyAppends), the
 * model is marked `appended` instead: its script runs the same code unless the
 * added code changes state on import, such as a registry its functions read. No model is
 * rebuilt with a Python module, so none of those is marked.
 */
export function moduleImporters(pack: Pack, name: string): ModuleImporter[] {
  const current = pack.modules?.find((item) => item.name === name)?.path;
  const sources = new Map<string, string | undefined>();
  const source = (relative: string) => {
    if (!sources.has(relative)) sources.set(relative, readPackModuleVersion(pack.id, relative));
    return sources.get(relative);
  };
  const appended = (used: string) => {
    const before = source(used);
    const now = current && source(current);
    return before != null && now != null && onlyAppends(before, now);
  };
  return pack.models.flatMap((model) => {
    const used = selectedRevision(model)?.modules?.[name];
    if (!used) return [];
    const stale =
      used !== current &&
      !(current && isPythonFile(current)) &&
      (appended(used) ? { appended: true as const } : { outdated: true as const });
    return [{ modelId: model.id, name: model.name, ...stale }];
  });
}

/**
 * Importers for a tool result: the first `limit`, outdated first, with counts
 * when there are more. A module shared by a whole pack has hundreds.
 */
export function importerList(importers: ModuleImporter[], limit: number) {
  const rank = (item: ModuleImporter) => (item.outdated ? 0 : item.appended ? 1 : 2);
  const importedBy = [...importers].sort((a, b) => rank(a) - rank(b)).slice(0, limit);
  if (importers.length <= limit) return { importedBy };
  return {
    importedBy,
    importers: {
      total: importers.length,
      outdated: importers.filter((item) => item.outdated).length,
      appended: importers.filter((item) => item.appended).length,
      shown: limit,
    },
  };
}

/**
 * The compact module list pack_context shows by default: what each module is for and
 * how many models import it, naming only the outdated ones to rerun. Module details
 * give the version, the source and every importer.
 */
export function moduleIndex(pack: Pack, modules = pack.modules ?? []) {
  const sources = readPackModules(pack.id);
  return modules.map(({ name, copiedFrom }) => {
    const importers = moduleImporters(pack, name);
    const outdated = importers.filter((item) => item.outdated);
    const summary = moduleSummary(sources[name]!.code);
    return {
      name,
      summary: summary.length > 100 ? `${summary.slice(0, 100)}…` : summary,
      importers: importers.length,
      ...(outdated.length && { outdated: outdated.length, importedBy: outdated.slice(0, 3) }),
      ...(copiedFrom && { copiedFrom }),
    };
  });
}

/** Records the module versions a job's code imported, from its report. */
export function importedModules(
  modules: Record<string, { path: string }>,
  imported: string[] = [],
): Record<string, string> {
  return Object.fromEntries(
    imported.flatMap((name) => (modules[name] ? [[name, modules[name].path]] : [])),
  );
}

/** The versions a revision imported, as tool results show them; undefined when none. */
export function moduleVersions(used: Record<string, string>): Record<string, string> | undefined {
  const entries = Object.entries(used);
  return entries.length
    ? Object.fromEntries(entries.map(([name, path]) => [name, moduleVersion(path)]))
    : undefined;
}
