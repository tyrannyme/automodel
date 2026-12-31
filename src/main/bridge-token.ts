import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** What a caller of the window's bridge must send. The engine reads it from the same file. */
export function bridgeToken(userData: string): string {
  const file = path.join(userData, "window-token");
  try {
    return fs.readFileSync(file, "utf8").trim();
  } catch {
    const token = crypto.randomBytes(32).toString("hex");
    fs.writeFileSync(file, token, { mode: 0o600 });
    return token;
  }
}
