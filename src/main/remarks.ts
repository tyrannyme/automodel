import fs from "node:fs";
import {
  newRemarkSchema,
  remarkSchema,
  thePerson,
  type NewRemark,
  type Remark,
  type RemarkState,
} from "../shared/remarks.ts";
import { CatkitError } from "../shared/errors.ts";
import { readDisposable, writeJson } from "./json-file.ts";
import { changeFilesIn, getPack, packFile } from "./store.ts";
import { writeWhole } from "./whole-file.ts";

/**
 * Remarks are files of their own beside `pack.json`: `remarks/ID.json`, and `ID.png` for the
 * marked view. The app and the engine both write them, under the pack's lock.
 */
const folderOf = (packId: string) => packFile(packId, "remarks");
const isId = (value: string) => /^[a-f0-9-]{36}$/.test(value);
const pictureLimit = 30 * 1024 * 1024;
const pngStart = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function inFolder(packId: string, id: string, ending: "json" | "png"): string {
  if (!isId(id)) throw new CatkitError("bad_input", "That isn't the ID of a remark.");
  return packFile(packId, `remarks/${id}.${ending}`);
}

const kept = new Map<string, { stamp: string; remarks: Remark[] }>();

/** The folder's own time changes with every remark written or removed. */
function stampOf(folder: string): string | undefined {
  try {
    return String(fs.statSync(folder, { bigint: true }).mtimeNs);
  } catch {
    return undefined;
  }
}

/** Every remark of a pack, oldest first. One that can't be read is left out, and stays on disk. */
export function packRemarks(packId: string): readonly Remark[] {
  const folder = folderOf(packId);
  const stamp = stampOf(folder);
  if (stamp === undefined) return [];
  const known = kept.get(folder);
  if (known?.stamp === stamp) return known.remarks;
  const remarks = fs
    .readdirSync(folder)
    .filter((name) => name.endsWith(".json") && isId(name.slice(0, -5)))
    .flatMap((name) => {
      // As it is on disk, with any field a newer CatKit put there: the next change writes it back.
      const remark = readDisposable<Remark>(packFile(packId, `remarks/${name}`));
      return remarkSchema.safeParse(remark).success && remark!.id === name.slice(0, -5)
        ? [remark!]
        : [];
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  kept.set(folder, { stamp, remarks });
  return remarks;
}

export function readRemark(packId: string, id: string): Remark {
  const matches = packRemarks(packId).filter(
    (remark) => remark.id === id || (id.length >= 4 && remark.id.startsWith(id)),
  );
  if (matches.length === 1) return matches[0]!;
  throw new CatkitError(
    matches.length ? "ambiguous" : "not_found",
    `${matches.length || "No"} remarks of this pack have the ID ${JSON.stringify(id)}.`,
    "list_remarks has their IDs.",
  );
}

/** The marked view of a remark, if one was sent. */
export function remarkPicture(packId: string, { id, picture }: Remark): string | undefined {
  const file = inFolder(packId, id, "png");
  return picture && fs.existsSync(file) ? file : undefined;
}

const now = () => new Date().toISOString();
const change = <T>(packId: string, work: () => T): T => changeFilesIn(folderOf(packId), work);
function save(packId: string, remark: Remark): Remark {
  remarkSchema.parse(remark);
  writeJson(inFolder(packId, remark.id, "json"), remark);
  return remark;
}

export function addRemark(packId: string, given: NewRemark, picture?: Uint8Array): Remark {
  const { success, data, error } = newRemarkSchema.safeParse(given);
  if (!success) throw new CatkitError("bad_input", error.issues[0]!.message);
  const image = picture && Buffer.from(picture);
  if (image && (image.length > pictureLimit || !image.subarray(0, 8).equals(pngStart)))
    throw new CatkitError("bad_input", "The marked view must be a PNG of up to 30 MB.");
  return change(packId, () => {
    getPack(packId);
    const at = now();
    const id = crypto.randomUUID();
    const remark: Remark = {
      ...data,
      id,
      createdAt: at,
      updatedAt: at,
      state: "waiting",
      picture: image !== undefined,
      answers: [],
    };
    if (image) {
      fs.mkdirSync(folderOf(packId), { recursive: true });
      writeWhole(inFolder(packId, id, "png"), image);
    }
    return save(packId, remark);
  });
}

/** Adds an answer, or changes the state alone. What the person adds waits for an agent again. */
export function answerRemark(
  packId: string,
  id: string,
  by: string,
  text: string | undefined,
  state: RemarkState = by === thePerson ? "waiting" : "answered",
): Remark {
  return change(packId, () => {
    const remark = readRemark(packId, id);
    const said = text?.trim();
    if (said && remark.answers.length >= 100)
      throw new CatkitError("bad_input", "This remark is full.", "Go on in a new one.");
    const at = now();
    // What the person adds is new to whoever read the rest.
    const { readBy, ...unread } = remark;
    return save(packId, {
      ...unread,
      ...(readBy && by !== thePerson && { readBy }),
      updatedAt: at,
      state,
      answers: said
        ? [...remark.answers, { by: by.slice(0, 200), at, text: said }]
        : remark.answers,
    });
  });
}

/** Notes which agent read a remark whole, so the person sees that it arrived. */
export function markRead(packId: string, id: string, by: string): Remark {
  const remark = readRemark(packId, id);
  if (remark.readBy === by) return remark;
  return change(packId, () =>
    save(packId, { ...readRemark(packId, id), readBy: by.slice(0, 200) }),
  );
}

export function deleteRemark(packId: string, id: string): void {
  change(packId, () => {
    const remark = readRemark(packId, id);
    for (const ending of ["json", "png"] as const)
      fs.rmSync(inFolder(packId, remark.id, ending), { force: true });
  });
}
