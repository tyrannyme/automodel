import { CatkitError } from "./errors.ts";

/** Lines that start with these are TypeScript, and never Python. */
const typescript =
  /^\s*(?:export\s+(?:default|const|let|function|async|class|type|interface|\{|\*)|(?:const|let|var|interface)\s+[\w$[{]|function\s*\*?\s*[\w$]*\s*\(|import\s+(?:type\s+)?(?:["'{*]|[\w$]+\s*,?\s*(?:\{[^}]*\}\s*)?from\s*["']))/m;

/** Lines, or names anywhere, that only a Python script has. */
const python =
  /^\s*(?:from\s+[\w.]+\s+import\b|import\s+[\w.]+(?:\s+as\s+\w+)?(?:\s*,\s*[\w.]+(?:\s+as\s+\w+)?)*\s*(?:#.*)?$|def\s+\w+\s*\(|(?:class|for|while|if|elif|else|with|try|except)\b.*:\s*(?:#.*)?$|print\s*\()|\bbpy\b|\bcatkit_[a-z]\w*/m;

/** Whether a script is Python. What is neither for certain counts as TypeScript, which says what is wrong with it. */
export function isPython(code: string): boolean {
  const said = code.replace(/("""|''')[\s\S]*?\1/g, (text) => (text.includes("\n") ? "" : text));
  return !typescript.test(said) && (python.test(said) || (said !== code && !said.trim()));
}

/** The ending of a script's file in a pack. */
export const scriptEnding = ".ts";

/** Whether a script or module saved in a pack is Python: packs keep those, and nothing runs them. */
export const isPythonFile = (file: string): boolean => file.endsWith(".py");

/** How to go on where a script is Python. */
export const pythonRefused = (what = "This script"): CatkitError =>
  new CatkitError(
    "bad_input",
    `${what} is Python, which CatKit doesn't run: a model's script is TypeScript, for Flesh. Nothing was run or saved.`,
    'To change a model made with Python, use refine_model { code } with a script that starts from its GLB: import model from "model"; import { moving } from "flesh"; export default moving(model, { parts: { … } }). Or write the whole model anew as a TypeScript script, with rebuild: true if it has versions. guide { topic: "flesh" } has every word.',
  );
