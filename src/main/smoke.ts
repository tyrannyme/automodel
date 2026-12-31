import { setTimeout as delay } from "node:timers/promises";
import type { BrowserWindow } from "electron";

/**
 * `catkit --smoke`: starts CatKit hidden on a new data folder in the system's temp folder,
 * waits for the window and the engine, and says whether they came up. It proves a built package works.
 */
export async function smokeTest(options: {
  window: BrowserWindow;
  /** Starts the engine as the first tool call would. */
  startEngine(): Promise<unknown>;
  timeoutMs?: number;
}): Promise<boolean> {
  const checks = {
    // The sample pack's models reach the screen through the store, IPC and the renderer.
    window: () =>
      options.window.webContents.executeJavaScript(
        `document.querySelector(".app-bar") !== null &&
          window.catkit.listPacks().then((packs) => packs.length > 0)`,
      ) as Promise<boolean>,
    engine: () => options.startEngine().then(() => true),
  };
  const deadline = Date.now() + (options.timeoutMs ?? 120_000);
  const results = await Promise.all(
    Object.entries(checks).map(async ([name, check]) => {
      const started = Date.now();
      let problem: unknown;
      while (Date.now() < deadline) {
        if (await check().catch((error: unknown) => void (problem = error))) {
          console.log(`[catkit] Smoke test: ${name} ready after ${Date.now() - started} ms.`);
          return true;
        }
        await delay(250);
      }
      console.error(`[catkit] Smoke test: the ${name} never became ready.`, problem ?? "");
      return false;
    }),
  );
  const session = options.window.webContents.session;
  const dictionaries = session.getSpellCheckerLanguages();
  if (dictionaries.length)
    console.error("[catkit] Unexpected spelling dictionaries:", dictionaries);
  const passed = results.every(Boolean) && !dictionaries.length;
  console.log(`[catkit] Smoke test ${passed ? "passed" : "failed"}.`);
  return passed;
}
