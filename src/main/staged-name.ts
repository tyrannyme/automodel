import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";

/** Linux numbers processes per namespace, so in a container another one's ID says nothing. */
export function processNamespace(): string {
  try {
    return /\[(\d+)\]/.exec(fs.readlinkSync("/proc/self/ns/pid"))?.[1] ?? "0";
  } catch {
    return "0";
  }
}

/** This machine and its process namespace: elsewhere a process ID says nothing. */
const here = createHash("sha256")
  .update(`${os.hostname()} ${processNamespace()}`)
  .digest("hex")
  .slice(0, 8);

/** Where this process writes a file before it takes its place. */
export const stagedName = (target: string) =>
  `${target}.${process.pid}-${here}-${randomUUID().slice(0, 8)}.tmp`;

/** The process on this machine that staged a file, if one did. */
export function stagedBy(name: string): number | undefined {
  const [, pid, place] = /\.(\d+)-([0-9a-f]{8})-[0-9a-f]{8}\.tmp$/.exec(name) ?? [];
  return place === here ? Number(pid) : undefined;
}

/**
 * Whether a file is one CatKit is still writing, or left when it was killed. Older versions
 * named some without the process.
 */
export const isStaged = (name: string) => /\.(?:\d+-[0-9a-f]{8}-)?[0-9a-f]{8}\.tmp$/.test(name);
