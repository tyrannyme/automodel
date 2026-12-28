import type { ModelRevision } from "./pack.ts";

/** What makes a model: Blender runs Python, Flesh runs TypeScript. */
export type Engine = "blender" | "flesh";

/** Lines that start with these are TypeScript, and never Python. */
const typescript =
  /^\s*(?:export\s+(?:default|const|let|function|async|class|type|interface|\{|\*)|(?:const|let|var|interface)\s+[\w$[{]|function\s*\*?\s*[\w$]*\s*\(|import\s+(?:type\s+)?(?:["'{*]|[\w$]+\s*,?\s*(?:\{[^}]*\}\s*)?from\s*["']))/m;

/** A script says itself which engine it is for: TypeScript is Flesh's, anything else Blender's. */
export const scriptEngine = (code: string): Engine =>
  typescript.test(code.replace(/("""|''')[\s\S]*?\1/g, "")) ? "flesh" : "blender";

export const languageOf = (engine: Engine) => (engine === "flesh" ? "TypeScript" : "Python");

/** The ending of a script's file in a pack. */
export const scriptEnding = (engine: Engine) => (engine === "flesh" ? ".ts" : ".py");

/** The engine a saved file is for, by its ending. */
export const fileEngine = (file: string): Engine => (file.endsWith(".ts") ? "flesh" : "blender");

/** What made a version. One that came as a finished file, such as an import, has no engine. */
export const revisionEngine = (
  revision: Pick<ModelRevision, "source" | "scriptPath">,
): Engine | undefined =>
  revision.scriptPath
    ? fileEngine(revision.scriptPath)
    : revision.source === "flesh" || revision.source === "blender"
      ? revision.source
      : undefined;
