import path from "node:path";
import { z } from "zod";
import { damagedFile, readJson, writeJson } from "../main/json-file.ts";
import { withFileLock } from "../main/pack-lock.ts";
import { CatkitError } from "../shared/errors.ts";

const settingsSchema = z.object({
  review: z.object({ by: z.enum(["agent", "person", "off"]).default("agent") }).prefault({}),
  blender: z
    // Without a number the engine goes by the machine: see blender-room.ts.
    .object({ workers: z.number().int().min(1).max(8).nullable().default(null) })
    .prefault({}),
  /** What a new model is asked for in: Python for Blender, or TypeScript for Flesh. */
  models: z.object({ engine: z.enum(["blender", "flesh"]).default("blender") }).prefault({}),
});
export type Settings = z.infer<typeof settingsSchema>;

const fileIn = (userData: string) => path.join(userData, "settings.json");

/**
 * The file as it is, with whatever another version of CatKit keeps in it; undefined without one.
 * Reviews by a model of CatKit's own, which a file may still ask for, go to the agent.
 */
function savedSettings(userData: string): Record<string, unknown> | undefined {
  const file = fileIn(userData);
  const next = "Correct that file, or delete it to go back to the defaults.";
  const saved = readJson<Record<string, unknown>>(file, next);
  if (saved === undefined) return undefined;
  const { review } = saved as { review?: { by?: unknown } };
  if (review?.by === "model") review.by = "agent";
  const { error } = settingsSchema.safeParse(saved);
  if (error) throw damagedFile(file, z.prettifyError(error), next);
  return saved;
}

/** The person's settings, shared by every library of theirs. */
export const readSettings = (userData: string): Settings =>
  settingsSchema.parse(savedSettings(userData) ?? {});

/**
 * Sets one setting by its dotted name, such as `review.by`. Engines of other libraries share the
 * file, so it is read, checked and replaced under one lock: no change undoes another.
 */
export const changeSetting = (userData: string, name: string, given: unknown): Settings =>
  withFileLock(`${fileIn(userData)}.lock`, () => change(userData, name, given));

function change(userData: string, name: string, given: unknown): Settings {
  // How a shell writes it.
  const value = given === "null" ? null : given;
  const settings = readSettings(userData) as unknown as Record<string, Record<string, unknown>>;
  const [group = "", key = ""] = name.split(".");
  if (!settings[group] || !Object.hasOwn(settings[group], key))
    throw new CatkitError(
      "bad_input",
      `There is no setting ${JSON.stringify(name)}.`,
      `Use one of ${Object.entries(settings)
        .flatMap(([group, keys]) => Object.keys(keys).map((key) => `${group}.${key}`))
        .join(", ")}.`,
    );
  settings[group][key] = value;
  const parsed = settingsSchema.safeParse(settings);
  if (!parsed.success)
    throw new CatkitError("bad_input", `${name}: ${parsed.error.issues[0]!.message}`);
  const saved = savedSettings(userData) ?? {};
  writeJson(fileIn(userData), {
    ...saved,
    [group]: { ...(saved[group] as object | undefined), [key]: value },
  });
  return parsed.data;
}
