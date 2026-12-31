import path from "node:path";
import fs from "node:fs";
import { app, BrowserWindow, ipcMain, shell } from "electron";
import { autoUpdater } from "electron-updater";
import {
  canReplace,
  leaveAppImageEnvironment,
  reopenAfterExit,
  replaceAppImage,
  runningAppImage,
} from "./app-image.ts";
import { serveAssets } from "./asset-protocol.ts";
import { bridgeToken } from "./bridge-token.ts";
import { blenderAvailable, openBlender } from "./blender.ts";
import { staysInApp } from "./navigation.ts";
import { guardClosedOutputPipes } from "./output-pipe.ts";
import { engineByCommand, runningEngine, stopEngine } from "../engine/client.ts";
import { libraryFolder } from "../engine/library.ts";
import { findPack } from "../engine/names.ts";
import { stopWorkers } from "../engine/worker.ts";
import { CatkitError } from "../shared/errors.ts";
import { rememberApp } from "./installed-app.ts";
import { freePort, savedPort, savePort } from "./ports.ts";
import { registerProjectIpc } from "./project-ipc.ts";
import { registerRemarkIpc } from "./remark-ipc.ts";
import { startPlaygroundAgent } from "./playground-agent.ts";
import { quitAfter } from "./quit.ts";
import { claimProfile } from "./single-instance.ts";
import { smokeTest } from "./smoke.ts";
import { createUpdates } from "./updates.ts";
import { readUserProfile, saveUserProfile } from "./user-profile.ts";
import {
  addFixture,
  addModel,
  addMarkdownDocument,
  addModelReference,
  addPdfDocument,
  addReference,
  readDocumentPages,
  removeDocument,
  importHdri,
  removeHdri,
  createPack,
  deleteModel,
  deleteScene,
  ensureSamplePack,
  getPack,
  getPackText,
  importConverted,
  importModel,
  listPacks,
  scanPacks,
  readAsset,
  readAssetBytes,
  readThumbnail,
  saveThumbnail,
  removeCapture,
  renameCapture,
  saveCapture,
  savePalette,
  deletePalette,
  savePackNote,
  deletePackNote,
  setPackFavorite,
  setPackCover,
  setScene,
  replaceScene,
  updateModel,
  updateDocument,
  updateModelReference,
  updatePack,
  updateReference,
  removeReference,
} from "./store.ts";
import { modelColorSlots } from "./color-slots.ts";
import { sweepTemporary, temporaryFolder } from "./temporary.ts";
import type { ProjectPalette } from "@shared/project-palette.ts";
import type { ModelPatch, PackPatch, PlaygroundScene } from "@shared/pack.ts";
import type { UserProfile } from "@shared/user-profile.ts";
import type { WindowAction } from "@shared/window-action.ts";
import { newModels } from "../engine/new-models.ts";

guardClosedOutputPipes();
app.enableSandbox();

// Windows shows notifications only from the ID on the installer's shortcut.
if (app.isPackaged && process.platform === "win32") app.setAppUserModelId("me.tyranny.catkit");

const smoke = process.argv.includes("--smoke");
// Measure or test CatKit on the desktop GPU without taking focus from another window.
const hidden = smoke || process.env.CATKIT_START_HIDDEN === "1";
const appImage = runningAppImage();
leaveAppImageEnvironment();

// Development data lives in the checkout, so concurrent git worktrees never share
// packs, tokens or ports with each other or with the installed app.
const installedUserData = app.getPath("userData");
const devUserData = app.isPackaged ? undefined : path.join(app.getAppPath(), ".catkit-data");
const userData = smoke ? temporaryFolder("smoke") : (process.env.CATKIT_USER_DATA ?? devUserData);
if (userData) {
  const fresh = !fs.existsSync(userData);
  fs.mkdirSync(userData, { recursive: true });
  app.setPath("userData", path.resolve(userData));
  // Start a new checkout with the profile saved in the installed app.
  const profile = path.join(installedUserData, "profile.json");
  if (fresh && fs.existsSync(profile))
    fs.copyFileSync(profile, path.join(userData, "profile.json"));
}
let quitting: () => boolean = () => false;
const first = claimProfile(app, {
  quitting: () => quitting(),
  bringUp() {
    for (const window of BrowserWindow.getAllWindows()) if (!hidden) bringUp(window);
  },
  reopen() {
    if (appImage) reopenAfterExit(appImage);
    else if (app.isPackaged) app.relaunch();
  },
});
if (!first) {
  console.log(`[catkit] CatKit is already open on ${app.getPath("userData")}.`);
  // Not `quit`, which would stop the engine that the open one uses.
  app.exit(0);
}
/** The packs, where the `catkit` command finds them too. */
const library = smoke
  ? path.join(app.getPath("userData"), "packs-data")
  : libraryFolder(undefined, { ...process.env, CATKIT_USER_DATA: app.getPath("userData") });
// Blender outlives CatKit and keeps its working folder, which must not be the install's.
if (app.isPackaged) process.chdir(app.getPath("home"));
let playgroundAgent: Awaited<ReturnType<typeof startPlaygroundAgent>> | undefined;

// Headless model conversion in this process locates its Blender scripts here.
process.env.CATKIT_APP_ROOT ??= app.isPackaged ? process.resourcesPath : app.getAppPath();

const fixtureRoot = () =>
  app.isPackaged
    ? path.join(process.resourcesPath, "fixtures")
    : path.join(process.cwd(), "fixtures");

/** The pack `catkit open` asked for, until the window takes it. */
let packToOpen: string | undefined;

/** Brings the window up for `catkit open`, on the pack it names. */
function openFor(request: { library?: unknown; pack?: unknown }): string | undefined {
  if (request.library !== library)
    throw new CatkitError(
      "conflict",
      `The CatKit app is open on another library, ${library}.`,
      "Close it first, or name that library with --library.",
    );
  const pack = typeof request.pack === "string" ? findPack(request.pack) : undefined;
  packToOpen = pack?.id;
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send("catkit:open-pack");
    if (!hidden) bringUp(window);
  }
  return pack?.name;
}

function bringUp(window: BrowserWindow): void {
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}

/** The zips and development runs can't replace themselves, so they never look for updates. */
function canUpdate(): boolean {
  if (!app.isPackaged || smoke) return false;
  if (process.platform === "win32") {
    const uninstaller = `Uninstall ${app.getName()}.exe`;
    return fs.existsSync(path.join(path.dirname(process.execPath), uninstaller));
  }
  return appImage !== undefined && canReplace(appImage);
}

const updates = createUpdates(autoUpdater, (state) => {
  for (const window of BrowserWindow.getAllWindows())
    window.webContents.send("catkit:update-changed", state);
});

function registerUpdateIpc(): void {
  ipcMain.handle("catkit:update-state", () => updates.state());
  // On Windows the updater runs the installer when CatKit quits. Its AppImage install
  // deletes the old file before the new one is in place, so CatKit does that itself.
  autoUpdater.autoInstallOnAppQuit = !appImage;
  ipcMain.handle("catkit:download-update", async () => {
    const update = await updates.download();
    if (!update || !appImage) return;
    app.once("quit", () => {
      try {
        replaceAppImage(appImage, update);
      } catch (cause) {
        console.error("[catkit] Could not install the update:", cause);
      }
    });
  });
  ipcMain.handle("catkit:install-update", () => {
    if (updates.state().status !== "ready") return;
    if (!appImage) return autoUpdater.quitAndInstall(true, true);
    reopenAfterExit(appImage);
    app.quit();
  });
}

function registerIpc(): void {
  registerProjectIpc(library);
  registerRemarkIpc(library);
  registerUpdateIpc();
  ipcMain.on("catkit:playground-reply", (event, requestId: unknown, reply: unknown) => {
    if (event.senderFrame !== event.sender.mainFrame) return;
    playgroundAgent?.reply(event.sender.id, requestId, reply);
  });
  ipcMain.handle("catkit:window-state", (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    return { maximized: window?.isMaximized() ?? false };
  });
  ipcMain.on("catkit:window-action", (event, action: WindowAction) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (!window || (hidden && action !== "close")) return;
    switch (action) {
      case "minimize":
        window.minimize();
        break;
      case "toggle-maximize":
        if (window.isMaximized()) window.unmaximize();
        else window.maximize();
        break;
      case "close":
        window.close();
        break;
    }
  });
  ipcMain.handle("catkit:blender-status", () => ({
    // The engine starts Blender when work needs it, unless it was given one that runs already.
    found: blenderAvailable(),
    engine: newModels(app.getPath("userData")).engine,
  }));
  ipcMain.handle("catkit:get-profile", () => readUserProfile(app.getPath("userData")));
  ipcMain.handle("catkit:save-profile", (_event, profile: UserProfile) =>
    saveUserProfile(app.getPath("userData"), profile),
  );
  ipcMain.handle("catkit:open-blender", () => openBlender());
  ipcMain.handle("catkit:pack-to-open", () => {
    const packId = packToOpen;
    packToOpen = undefined;
    return packId;
  });
  // While the renderer loads its modules, prepare the JSON for the pack it will
  // open. Its actual list and pack requests still check for intervening edits.
  ipcMain.once("catkit:prepare-pack", () => {
    try {
      const first = listPacks()[0];
      if (first) getPackText(first.id);
    } catch {
      // A pack can disappear between listing it and reading it.
    }
  });
  ipcMain.handle("catkit:list-packs", () => listPacks());
  ipcMain.handle("catkit:scan-packs", () => scanPacks());
  ipcMain.handle("catkit:get-pack-text", (_event, packId: string) => getPackText(packId));
  ipcMain.handle("catkit:create-pack", (_event, name: string) => createPack(name));
  ipcMain.handle("catkit:update-pack", (_event, packId: string, patch: PackPatch) =>
    updatePack(packId, patch),
  );
  ipcMain.handle("catkit:set-pack-favorite", (_event, packId: string, favorite: boolean) =>
    setPackFavorite(packId, favorite),
  );
  ipcMain.handle("catkit:set-pack-cover", (_event, packId: string, capture: string | null) =>
    setPackCover(packId, capture),
  );
  ipcMain.handle("catkit:save-palette", (_event, packId: string, palette: ProjectPalette) =>
    savePalette(packId, palette),
  );
  ipcMain.handle("catkit:delete-palette", (_event, packId: string, paletteId: string) =>
    deletePalette(packId, paletteId),
  );
  ipcMain.handle(
    "catkit:save-note",
    (_event, packId: string, note: { title: string; text: string }, noteId?: string) =>
      savePackNote(packId, note, noteId),
  );
  ipcMain.handle("catkit:delete-note", (_event, packId: string, noteId: string) =>
    deletePackNote(packId, noteId),
  );
  ipcMain.handle("catkit:add-model", (_event, packId: string, name: string, brief?: string) =>
    addModel(packId, name, brief),
  );
  ipcMain.handle(
    "catkit:update-model",
    (_event, packId: string, modelId: string, patch: ModelPatch) =>
      updateModel(packId, modelId, patch),
  );
  ipcMain.handle("catkit:delete-model", (_event, packId: string, modelId: string) =>
    deleteModel(packId, modelId),
  );
  ipcMain.handle(
    "catkit:import-model",
    (_event, packId: string, modelId: string | null, name: string, base64: string) =>
      importModel(packId, modelId, name, base64),
  );
  ipcMain.handle(
    "catkit:import-converted",
    (_event, packId: string, modelId: string | null, name: string, filePath: string) =>
      importConverted(packId, modelId, name, filePath),
  );
  ipcMain.handle("catkit:add-fixture", (_event, packId: string, fixtureFile: string) =>
    addFixture(packId, fixtureFile, fixtureRoot()),
  );
  ipcMain.handle("catkit:import-hdri", (_event, packId: string, filePath: string) =>
    importHdri(packId, filePath),
  );
  ipcMain.handle("catkit:remove-hdri", (_event, packId: string, hdriPath: string) =>
    removeHdri(packId, hdriPath),
  );
  ipcMain.handle(
    "catkit:add-markdown-document",
    (_event, packId: string, name: string, text: string) => addMarkdownDocument(packId, name, text),
  );
  ipcMain.handle(
    "catkit:add-pdf-document",
    (
      _event,
      packId: string,
      name: string,
      source: Uint8Array,
      pages: { text: string; image: Uint8Array }[],
    ) => addPdfDocument(packId, name, source, pages),
  );
  ipcMain.handle(
    "catkit:update-document",
    (_event, packId: string, documentId: string, patch: { name?: string; note?: string }) =>
      updateDocument(packId, documentId, patch),
  );
  ipcMain.handle("catkit:remove-document", (_event, packId: string, documentId: string) =>
    removeDocument(packId, documentId),
  );
  ipcMain.handle("catkit:read-document-pages", (_event, packId: string, documentId: string) =>
    readDocumentPages(packId, documentId),
  );
  ipcMain.handle(
    "catkit:add-reference",
    (_event, packId: string, name: string, base64: string, mime: string) =>
      addReference(packId, name, base64, mime),
  );
  ipcMain.handle(
    "catkit:update-reference",
    (_event, packId: string, referenceId: string, patch: { name?: string; note?: string }) =>
      updateReference(packId, referenceId, patch),
  );
  ipcMain.handle(
    "catkit:remove-reference",
    (_event, packId: string, referenceId: string, modelId?: string) =>
      removeReference(packId, referenceId, modelId),
  );
  ipcMain.handle(
    "catkit:add-model-reference",
    (_event, packId: string, modelId: string, name: string, base64: string, mime: string) =>
      addModelReference(packId, modelId, name, base64, mime),
  );
  ipcMain.handle(
    "catkit:update-model-reference",
    (
      _event,
      packId: string,
      modelId: string,
      referenceId: string,
      patch: { name?: string; note?: string },
    ) => updateModelReference(packId, modelId, referenceId, patch),
  );
  ipcMain.handle("catkit:read-asset", (_event, packId: string, relative: string) =>
    readAsset(packId, relative),
  );
  ipcMain.handle("catkit:read-asset-bytes", (_event, packId: string, relative: string) =>
    readAssetBytes(packId, relative),
  );
  ipcMain.handle("catkit:color-slots", (_event, packId: string, modelId: string) =>
    modelColorSlots(getPack(packId), modelId),
  );
  ipcMain.handle("catkit:read-thumbnail", (_event, packId: string, relative: string) =>
    readThumbnail(packId, relative),
  );
  ipcMain.handle(
    "catkit:save-thumbnail",
    (_event, packId: string, relative: string, bytes: Uint8Array) =>
      saveThumbnail(packId, relative, bytes),
  );
  ipcMain.handle("catkit:set-scene", (_event, packId: string, scene: PlaygroundScene) =>
    setScene(packId, scene),
  );
  ipcMain.handle(
    "catkit:replace-scene",
    (
      _event,
      packId: string,
      expected: PlaygroundScene,
      next: PlaygroundScene,
      revisions?: Record<string, string>,
    ) => {
      replaceScene(packId, expected, next, revisions);
      // The text the window reads next anyway, kept until the pack changes again.
      return getPackText(packId);
    },
  );
  ipcMain.handle("catkit:delete-scene", (_event, packId: string, sceneId: string) =>
    deleteScene(packId, sceneId),
  );
  ipcMain.handle(
    "catkit:save-capture",
    (_event, packId: string, base64: string, sceneId?: string) =>
      saveCapture(packId, base64, sceneId),
  );
  ipcMain.handle(
    "catkit:rename-capture",
    (_event, packId: string, relative: string, name: string) =>
      renameCapture(packId, relative, name),
  );
  ipcMain.handle("catkit:remove-capture", (_event, packId: string, relative: string) =>
    removeCapture(packId, relative),
  );
}

function createWindow(): BrowserWindow {
  const mainWindow = new BrowserWindow({
    width: 1560,
    height: 940,
    minWidth: 1100,
    minHeight: 700,
    title: "CatKit",
    icon: app.isPackaged
      ? path.join(process.resourcesPath, "assets", "icon.png")
      : path.join(app.getAppPath(), "assets", "icon.png"),
    frame: false,
    show: false,
    focusable: !hidden,
    backgroundColor: "#ffffff",
    webPreferences: {
      spellcheck: false,
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: !hidden,
      offscreen: hidden,
    },
  });
  mainWindow.setMenu(null);
  // Links open in the user's browser; the app window never leaves CatKit.
  const openExternally = (url: string) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
  };
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternally(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (staysInApp(url, mainWindow.webContents.getURL())) return;
    event.preventDefault();
    openExternally(url);
  });
  const webContentsId = mainWindow.webContents.id;
  mainWindow.webContents.on("did-start-loading", () => playgroundAgent?.disconnect(webContentsId));
  mainWindow.webContents.on("render-process-gone", () =>
    playgroundAgent?.disconnect(webContentsId),
  );
  mainWindow.on("closed", () => playgroundAgent?.disconnect(webContentsId));
  const notifyWindowState = () => {
    if (!mainWindow.webContents.isDestroyed()) {
      mainWindow.webContents.send("catkit:window-state-changed", {
        maximized: mainWindow.isMaximized(),
      });
    }
  };
  mainWindow.on("maximize", notifyWindowState);
  mainWindow.on("unmaximize", notifyWindowState);
  mainWindow.once("ready-to-show", () => {
    if (hidden) console.log("[catkit] Window ready (hidden).");
    else mainWindow.show();
  });
  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) void mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  else
    void mainWindow.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  return mainWindow;
}

// Electron can request a dictionary before the first window opens, even with spellcheck off.
app.on("session-created", (session) => {
  session.setSpellCheckerLanguages([]);
  session.setSpellCheckerDictionaryDownloadURL("file:///");
});

app.on("ready", async () => {
  if (!first) return;
  process.env.CATKIT_DATA_DIR = library;
  process.env.CATKIT_SETTINGS_DIR = app.getPath("userData");
  if (app.isPackaged) rememberApp(app.getPath("userData"), appImage ?? process.execPath);
  sweepTemporary();
  serveAssets();
  registerIpc();
  const window = createWindow();
  // Let Chromium start the window while we read the pack list. This still runs
  // before the first IPC request or the playground bridge can access the store.
  try {
    ensureSamplePack(fixtureRoot());
  } catch (error) {
    // The window's own first read of the library says it to the person.
    console.error("[catkit] Could not open the library:", error);
  }
  try {
    const dataDir = app.getPath("userData");
    playgroundAgent = await startPlaygroundAgent({
      port: await freePort(savedPort(dataDir, "playground")),
      token: bridgeToken(dataDir),
      library,
      target() {
        const window = BrowserWindow.getAllWindows().find((item) => !item.isDestroyed());
        if (!window || window.webContents.isDestroyed()) return undefined;
        return {
          id: window.webContents.id,
          send: (request) => window.webContents.send("catkit:playground-request", request),
          cancel: (requestId) => window.webContents.send("catkit:playground-cancel", requestId),
        };
      },
      onOpen: openFor,
      onPackChanged(packId, tool) {
        for (const window of BrowserWindow.getAllWindows())
          if (!window.isDestroyed()) window.webContents.send("catkit:pack-changed", packId, tool);
      },
    });
    savePort(dataDir, "playground", playgroundAgent.port);
  } catch (error) {
    console.error("[catkit] Could not start the playground bridge:", error);
  }
  if (canUpdate()) updates.start();
  if (smoke) {
    const dataDir = app.getPath("userData");
    const passed = await smokeTest({
      window,
      startEngine: engineByCommand({ library, userData: dataDir }, process.env.CATKIT_APP_ROOT),
    });
    playgroundAgent?.close();
    await restEngine();
    app.exit(passed ? 0 : 1);
  }
});
/** Closes the engine with the app, unless it has work: a job goes on, as it does without the app. */
async function restEngine(): Promise<void> {
  const engine = await runningEngine(library);
  if (engine) await stopEngine(engine.discovery, true);
}

quitting = quitAfter(app, async () => {
  playgroundAgent?.close();
  // A backup cut short would leave its half-written file behind.
  await stopWorkers();
  await restEngine();
});
// Electron puts its own handlers in place of earlier ones, and those end the app at a second signal.
void app.whenReady().then(() => {
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => app.quit());
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
