import fs from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * Loads modules of Flesh by name. They are TypeScript, and Node takes no types out of a file
 * inside `node_modules`, where the installed command is.
 */
export function fleshFiles(folder: string): (name: string) => Promise<any> {
  const sources = pathToFileURL(path.join(folder, "src", "ts")).href;
  registerHooks({
    load: (url, context, next) =>
      url.startsWith(`${sources}/`)
        ? {
            format: "module",
            shortCircuit: true,
            source: stripTypeScriptTypes(fs.readFileSync(fileURLToPath(url), "utf8")),
          }
        : next(url, context),
  });
  return (name) => import(/* @vite-ignore */ `${sources}/${name}.ts`);
}
