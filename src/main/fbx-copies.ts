import crypto from "node:crypto";
import fs from "node:fs";
import { fbxCopyPath, fbxRecordPath } from "../shared/store-pack.ts";

/** What an FBX copy was made from and with, and the copy itself, each as a hash or a version. */
interface FbxRecord {
  glb: string;
  converter: string;
  fbx: string;
}

const sha = (bytes: Uint8Array) => crypto.createHash("sha256").update(bytes).digest("hex");
/** Bump when the FBX writer or any export setting changes. */
const converter = "catkit-fbx-2";

export function fbxRecord(glb: Uint8Array, fbx: Uint8Array): Buffer {
  const record: FbxRecord = { glb: sha(glb), converter, fbx: sha(fbx) };
  return Buffer.from(`${JSON.stringify(record, null, 2)}\n`);
}

export async function hasCurrentFbx(glbFile: string): Promise<boolean> {
  try {
    const record = JSON.parse(
      await fs.promises.readFile(fbxRecordPath(glbFile), "utf8"),
    ) as FbxRecord;
    if (record.converter !== converter) return false;
    return (
      record.glb === sha(await fs.promises.readFile(glbFile)) &&
      record.fbx === sha(await fs.promises.readFile(fbxCopyPath(glbFile)))
    );
  } catch {
    return false;
  }
}
