#!/usr/bin/env node
// Starts the command that Automodel brings. Agents have `catkit mcp` in their settings, which no release can change, so
// this has that name.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const home = os.homedir();

/** Where the app's command is on each system, whatever version is installed. */
function places() {
  if (process.platform === "win32") {
    const local = process.env.LOCALAPPDATA || path.join(home, "AppData", "Local");
    return [path.join(local, "Programs", "automodel-native", "automodel.com")];
  }
  if (process.platform === "darwin")
    return ["/Applications", path.join(home, "Applications")].map((folder) =>
      path.join(folder, "Automodel.app", "Contents", "MacOS", "out", "automodel"),
    );
  // The AppImage writes both when it starts. `appimage` links to where it is, and `cli` runs that.
  const data = path.join(process.env.XDG_DATA_HOME || path.join(home, ".local", "share"), "automodel");
  return fs.existsSync(path.join(data, "appimage")) ? [path.join(data, "cli")] : [];
}

const program = places().find((file) => fs.existsSync(file));
const words = process.argv.slice(2);

if (!program) {
  // Only to stderr: an agent reads stdout as MCP.
  console.error(
    `Automodel isn't installed here. Get it at https://github.com/tyrannyme/automodel/releases/latest and open it once.
Then this command works again. Your packs are where they were.`,
  );
  process.exitCode = 1;
} else if (process.platform === "win32") {
  // A program can't become another one on Windows, so this waits beside it.
  const child = spawn(program, words, { stdio: "inherit", windowsHide: true });
  // Ctrl C reaches both, and the command decides what it does.
  process.on("SIGINT", () => {});
  child.once("error", (error) => {
    console.error(`${program} didn't start: ${error.message}`);
    process.exitCode = 1;
  });
  child.once("exit", (code) => (process.exitCode = code ?? 1));
} else {
  process.removeAllListeners("warning");
  process.execve(program, [program, ...words], process.env);
}
