/**
 * The engine's program. The `catkit` command loads it only to run an engine, so
 * commands and MCP clients that merely call one start fast and stay small.
 */
import { describeOperation } from "./operation.ts";
import { operations } from "./operations.ts";
import { readSettings } from "./settings.ts";

export { checkBlender, serveBlender } from "./blender-pool.ts";
export { openEngine, runDaemon } from "./daemon.ts";
export { checkRenderer } from "./renderer.ts";
export { godotVersion } from "../main/godot-check.ts";
/** Refuses when the person's settings are damaged. */
export function checkSettings(userData: string): void {
  readSettings(userData);
}
export const describeOperations = () => operations.map(describeOperation);
