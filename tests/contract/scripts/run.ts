/**
 * The scripts of docs/contract/scripts.md, against what they should give.
 *
 *   node tests/contract/scripts/run.ts                 runs them with this checkout and compares
 *   node tests/contract/scripts/run.ts --out FOLDER    and writes every model and answer there
 *   node tests/contract/scripts/run.ts --check FOLDER  compares what another program wrote there
 *   node tests/contract/scripts/run.ts --update        takes what this checkout gives as right
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { runInvocation, type Invocation } from "../../../src/engine/context.ts";
import { runFleshJob } from "../../../src/engine/lib/flesh-job.ts";
import { fleshPlaces } from "../../../src/engine/flesh/places.ts";
import { glbClips } from "../../../src/shared/glb-clips.ts";
import { parseGlb } from "../../../src/shared/glb.ts";

const here = import.meta.dirname;
const expectedFile = path.join(here, "expected.json");
type Code = Record<string, { path: string; code: string }>;

interface Given {
  name: string;
  palette?: Record<string, string>;
  /** Picture files beside the script, by the name the script asks for. */
  references?: Record<string, string>;
  /** The case whose model the script changes, or asks about. */
  change?: string;
  model?: string;
}

interface Failing {
  name: string;
  script: string;
  modules?: Record<string, string>;
  palette?: Record<string, string>;
  seconds?: number;
}

export interface Expected {
  scripts: Record<string, Record<string, unknown>>;
  errors: Record<string, string>;
}

export const cases = fs
  .readdirSync(here, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map(({ name }) => name)
  .sort();
export const failing = JSON.parse(
  fs.readFileSync(path.join(here, "errors.json"), "utf8"),
) as Failing[];

const code = (sources: Record<string, string>): Code =>
  Object.fromEntries(
    Object.entries(sources).map(([name, text]) => [name, { path: `${name}.ts`, code: text }]),
  );

const paletteOf = (colors: Record<string, string> = {}) => ({
  id: "palette",
  name: "Palette",
  colors: Object.entries(colors).map(([name, color]) => ({ name, color })),
});

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** What can be told about a model without comparing bytes, for when the bytes differ. */
export function facts(glb: Uint8Array) {
  const document = parseGlb(glb).document as {
    nodes?: { name?: string; mesh?: number }[];
    meshes?: { primitives: { indices: number }[] }[];
    accessors?: { count: number }[];
    images?: unknown[];
    skins?: { joints: number[] }[];
  };
  const triangles = (mesh: number) =>
    document.meshes![mesh]!.primitives.reduce(
      (sum, { indices }) => sum + document.accessors![indices]!.count / 3,
      0,
    );
  const clips = glbClips(glb);
  return {
    sha256: sha256(glb),
    bytes: glb.length,
    parts: Object.fromEntries(
      (document.nodes ?? []).flatMap(({ name = "", mesh }) =>
        mesh === undefined ? [] : [[name, triangles(mesh)]],
      ),
    ),
    ...(document.images && { pictures: document.images.length }),
    ...(document.skins && { bones: document.skins[0]!.joints.length }),
    ...(clips.length && {
      clips: Object.fromEntries(clips.map(({ name, seconds }) => [name, seconds])),
    }),
  };
}

const models = new Map<string, Promise<{ model: Buffer; answer: Record<string, unknown> }>>();
/** Builds a case once, after the one it starts from. */
export function build(name: string) {
  const made = models.get(name) ?? run(name);
  models.set(name, made);
  return made;
}

async function run(name: string) {
  const folder = path.join(here, name);
  const read = (file: string) => fs.readFileSync(path.join(folder, file));
  const given = JSON.parse(read("job.json").toString()) as Given;
  const modules = path.join(folder, "modules");
  const from = given.change ?? given.model;
  const saved = from && (await build(from)).model;
  const { model, vox, report } = await runFleshJob({
    name: given.name,
    code: read("script.ts").toString(),
    modules: code(
      Object.fromEntries(
        (fs.existsSync(modules) ? fs.readdirSync(modules) : []).map((file) => [
          path.parse(file).name,
          fs.readFileSync(path.join(modules, file), "utf8"),
        ]),
      ),
    ),
    ...(given.palette && { palette: paletteOf(given.palette) }),
    references: Object.fromEntries(
      Object.entries(given.references ?? {}).map(([called, file]) => [
        called.toLowerCase(),
        { name: called, bytes: read(file), extension: path.extname(file) },
      ]),
    ),
    ...(saved && (given.change ? { change: saved } : { model: saved })),
  });
  const { printed = "", modules: used = [], notes = [] } = report;
  const said = { printed, modules: used, notes };
  return {
    model,
    answer: given.model ? said : { ...facts(model), ...(vox && { vox: sha256(vox) }), ...said },
  };
}

/** What a script that can't work is answered. */
export async function refusal(asked: Failing): Promise<string> {
  const limit = {
    timeoutMs: (asked.seconds ?? 60) * 1000,
    flesh: (_: string, go: () => unknown) => go(),
  };
  try {
    await runInvocation(limit as unknown as Invocation, () =>
      runFleshJob({
        name: "Model",
        code: asked.script,
        modules: code(asked.modules ?? {}),
        ...(asked.palette && { palette: paletteOf(asked.palette) }),
      }),
    );
  } catch (error) {
    return (error as Error).message;
  }
  return "";
}

/** Runs the work, a few at a time. */
export async function each<T>(all: T[], work: (one: T) => Promise<void>): Promise<void> {
  const left = [...all];
  const next = async (): Promise<void> => {
    const one = left.shift();
    if (one === undefined) return;
    await work(one);
    await next();
  };
  await Promise.all(Array.from({ length: Math.min(4, fleshPlaces()) }, next));
}

export const expected = (): Expected => JSON.parse(fs.readFileSync(expectedFile, "utf8"));

/** What differs, field by field. */
export const differences = (want: Record<string, unknown>, got: Record<string, unknown>) =>
  [...new Set([...Object.keys(want), ...Object.keys(got)])]
    .filter((key) => !isDeepStrictEqual(want[key], got[key]))
    .map((key) => `${key}: ${JSON.stringify(got[key])} instead of ${JSON.stringify(want[key])}`);

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      out: { type: "string" },
      check: { type: "string" },
      update: { type: "boolean" },
    },
  });
  const want = values.update ? { scripts: {}, errors: {} } : expected();
  const got: Expected = { scripts: {}, errors: {} };
  let wrong = 0;
  const compare = (
    name: string,
    right: Record<string, unknown>,
    given: Record<string, unknown>,
  ) => {
    const found = values.update ? [] : differences(right, given);
    if (found.length) wrong++;
    console.log(`${found.length ? "WRONG" : "ok   "} ${name}`);
    for (const line of found) console.log(`      ${line.slice(0, 400)}`);
  };
  if (values.check) {
    for (const name of cases) {
      const {
        printed: _,
        modules: _used,
        notes: _notes,
        vox: _vox,
        ...model
      } = want.scripts[name]!;
      const file = path.join(values.check, `${name}.glb`);
      if (!model.sha256) continue;
      if (fs.existsSync(file)) compare(name, model, facts(fs.readFileSync(file)));
      else console.log(`none  ${name}`);
    }
  } else {
    if (values.out) fs.mkdirSync(values.out, { recursive: true });
    await each(cases, async (name) => {
      const started = performance.now();
      const { model, answer } = await build(name);
      got.scripts[name] = answer;
      if (values.out) {
        if ("sha256" in answer) fs.writeFileSync(path.join(values.out, `${name}.glb`), model);
        fs.writeFileSync(path.join(values.out, `${name}.json`), JSON.stringify(answer, null, 2));
      }
      compare(
        `${name} (${Math.round(performance.now() - started)} ms)`,
        want.scripts[name] ?? {},
        answer,
      );
    });
    await each(failing, async (one) => {
      const said = (got.errors[one.name] = await refusal(one));
      compare(one.name, { error: want.errors[one.name] }, { error: said });
    });
    if (values.update) {
      const sorted = (all: object) =>
        Object.fromEntries(Object.entries(all).sort(([a], [b]) => (a < b ? -1 : 1)));
      const all = {
        scripts: sorted(got.scripts),
        errors: Object.fromEntries(failing.map(({ name }) => [name, got.errors[name]])),
      };
      fs.writeFileSync(expectedFile, `${JSON.stringify(all, null, 2)}\n`);
    }
  }
  process.exitCode = wrong ? 1 : 0;
}
