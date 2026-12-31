import { restoreHelp } from "@shared/backup-help.ts";
import type { Snap } from "../shared/scene-fit.ts";
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type Dispatch,
  type SetStateAction,
} from "react";
import { ViewErrorBoundary } from "./view-error-boundary.tsx";
import { errorMessage } from "./error-message.ts";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  Box,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Cuboid,
  FolderPlus,
  LoaderCircle,
  PenLine,
  Plus,
  TriangleAlert,
  Upload,
  X,
} from "@/icons.tsx";
import type {
  Pack,
  PackModel,
  PackSummary,
  PlaygroundScene,
  SceneObject,
  SceneShot,
  UnreadablePack,
} from "@shared/pack.ts";
import { putShot, removeShot } from "@shared/scene-shots.ts";
import { recolorObjects, type InstanceColorEdit } from "@shared/instance-colors.ts";
import {
  alignObjects,
  arrayObjects,
  distributeObjects,
  objectBox,
  type AlignTo,
  type Axis,
  type Box as BoundingBox,
} from "@shared/scene-arrange.ts";
import {
  duplicateObjects,
  groupObjects,
  pickObject,
  removeObjects,
  setObjectsHidden,
  ungroupObjects,
} from "@shared/scene-groups.ts";
import type { AnnotationDraft } from "@shared/annotations.ts";
import {
  comparePackSummaries,
  packSummary,
  sampleFixtures,
  selectedRevision,
} from "@shared/pack.ts";
import { StudioViewport, type ViewportHandle } from "@/viewport.tsx";
import { useSceneEditor } from "./scene-editor.ts";
import { readPack } from "./pack-read.ts";
import { shareUnchanged } from "@shared/share-unchanged.ts";
import { madeElsewhere, namedReads, toolEditLabel, type ChangeSource } from "./scene-history.ts";
import { usePlaygroundAgent, usePlaygroundRouter } from "./playground-agent.ts";
import { AgentViewport } from "./agent-viewport.tsx";
import { AppBar } from "@/app-bar.tsx";
import type { StudioCommands } from "./studio-commands.ts";
import type { LayoutControls } from "./studio-panel-layout.tsx";
import { StatusBar } from "./status-bar.tsx";
import { SelectionTaskBar } from "./selection-task-bar.tsx";
import { useTheme, type Theme } from "./theme.ts";
import { CommandSearch } from "./command-search.tsx";
import type { Command } from "./command-index.ts";
import { usePanelFocus } from "./use-panel-focus.ts";
import type { PackSwitcherActions } from "./pack-switcher.tsx";
import { dialogOpen, shortcuts, typingTarget } from "./shortcuts.ts";
import { InspectorRail } from "./inspector-rail.tsx";
import { ModelTray, type ModelTrayFilters, type StatusFilter } from "@/model-tray.tsx";
import { spreadPositions } from "./spread-placement.ts";
import { inFolder } from "./asset-filters.ts";
import { ReferenceSection } from "./reference-section.tsx";
import { DocumentSection } from "./document-section.tsx";
import { importDocument } from "./document-import.ts";
import { documentKind } from "@shared/documents.ts";
import { StoreImagesCard, StoreImagesRunner } from "./store-images.tsx";
import { StudioPanelLayout } from "@/studio-panel-layout.tsx";
import { LibraryPanel, type StudioView } from "@/library-panel.tsx";
import { DropMenu, DropMenuHeading, DropMenuItem } from "./drop-menu.tsx";
import { Modal } from "./modal.tsx";
import { ShotDialog, ShotsMenu, type ShotRequest } from "./shots-menu.tsx";
import { ArrayDialog, suggestedSpacing, type ArrayRequest } from "./array-dialog.tsx";
import { alignCommands, distributeCommands } from "./arrange-commands.ts";
import { ContextInspector } from "@/context-inspector.tsx";
import {
  applySceneSettings,
  groundSurfaceHeightAt,
  type SceneSettingsPatch,
} from "@shared/scene-environment.ts";
import { ScenePicker } from "@/scene-picker.tsx";
import { ProjectManager } from "@/project-manager.tsx";
import { DeletePackDialog } from "./delete-pack-dialog.tsx";
import { CaptureShelf } from "./capture-shelf.tsx";
import { AnnotationLayer } from "./annotation-layer.tsx";
import { renderAnnotatedImage } from "./annotation-drawing.ts";
import { remarkMarks } from "@shared/annotations.ts";
import type { NewRemark, Remark } from "@shared/remarks.ts";
import { RemarksPanel, type RemarkPick } from "./remarks-panel.tsx";
import { ReleaseDialog } from "./release-dialog.tsx";
import { PackCheckDialog } from "./pack-check-dialog.tsx";
import { SettingsDialog, type SettingsSection } from "./settings-dialog.tsx";

/** Everything Ctrl K can find, read from the open studio when the search opens. */
function commandIndex({
  studio,
  packs,
  activeId,
  packActions,
  onCheck,
  onReleases,
  onSettings,
  onTheme,
}: {
  studio: StudioCommands | null;
  packs: PackSummary[];
  activeId: string | null;
  packActions: PackSwitcherActions;
  onCheck: (() => void) | undefined;
  onReleases: (() => void) | undefined;
  onSettings(section: SettingsSection): void;
  onTheme(theme: Theme): void;
}): Command[] {
  const action = (
    id: string,
    label: string,
    run: (() => void) | undefined,
    extra: Partial<Command> = {},
  ): Command[] => (run ? [{ id, group: "Actions", label, run, ...extra }] : []);
  return [
    ...(studio
      ? [
          ...action("frame-selection", "Frame selection", () => studio.frame(), {
            shortcut: shortcuts.frameSelection,
            keywords: ["camera", "focus", "zoom"],
          }),
          ...action("frame-all", "Frame all", () => studio.frame(true), {
            shortcut: shortcuts.frameAll,
            keywords: ["camera", "zoom"],
          }),
          ...action("capture", "Capture this view", studio.capture, {
            keywords: ["screenshot", "image", "render"],
          }),
          ...action("mark", "Draw on this view", studio.annotate, {
            keywords: ["annotate", "mark", "remark"],
          }),
          ...action("remark", "Write a remark", studio.writeRemark, {
            keywords: ["agent", "say", "comment"],
          }),
          ...action(
            "undo",
            studio.undoLabel ? `Undo ${studio.undoLabel}` : "Undo scene edit",
            studio.canUndo ? studio.undo : undefined,
            { shortcut: shortcuts.undo, keywords: ["undo", "scene"] },
          ),
          ...action(
            "redo",
            studio.redoLabel ? `Redo ${studio.redoLabel}` : "Redo scene edit",
            studio.canRedo ? studio.redo : undefined,
            { shortcut: shortcuts.redo, keywords: ["redo", "scene"] },
          ),
          ...action("group", "Group selected objects", studio.group, {
            shortcut: shortcuts.group,
          }),
          ...action("ungroup", "Ungroup selected objects", studio.ungroup, {
            shortcut: shortcuts.ungroup,
          }),
          ...alignCommands.flatMap(({ axis, to, label }) =>
            action(`align-${axis}-${to}`, label, studio.align && (() => studio.align!(axis, to)), {
              keywords: ["align", "selection", axis],
            }),
          ),
          ...distributeCommands.flatMap(({ axis, label }) =>
            action(
              `distribute-${axis}`,
              label,
              studio.distribute && (() => studio.distribute!(axis)),
              {
                keywords: ["distribute", "space", "even", axis],
              },
            ),
          ),
          ...action("array", "Array…", studio.array, {
            keywords: ["repeat", "row", "grid", "circle", "copies", "duplicate"],
          }),
          ...action("new-model", "New model…", studio.newModel, { keywords: ["add", "create"] }),
          ...action("import-model", "Import GLB, FBX or VOX…", studio.importModel),
          ...action(
            "inspector",
            studio.inspectorOpen ? "Hide inspector" : "Show inspector",
            studio.toggleInspector,
            {
              shortcut: shortcuts.inspector,
            },
          ),
          ...action(
            "assets",
            studio.assetsOpen ? "Hide Assets" : "Show Assets",
            studio.toggleAssets,
          ),
          ...action("ready", "Show ready models", studio.showReadyModels),
          ...(["playground", "model", "pack"] as const).flatMap((view) =>
            action(
              `view-${view}`,
              `${view === "playground" ? "Scene" : view === "model" ? "Model" : "Pack"} view`,
              () => studio.showView(view),
            ),
          ),
        ]
      : []),
    ...action("check", "Check pack", onCheck),
    ...action("releases", "Releases…", onReleases, { keywords: ["export", "zip", "store"] }),
    ...action("new-pack", "New pack…", packActions.onCreate, { shortcut: shortcuts.newPack }),
    ...action("all-packs", "All packs…", packActions.onAllPacks, {
      shortcut: shortcuts.allPacks,
      keywords: ["projects", "open"],
    }),
    ...action("backup", "Back up pack…", packActions.onBackup),
    ...action("restore", "Restore from backup…", packActions.onRestore),
    ...action("delete-pack", "Delete pack…", packActions.onDelete),
    ...action("dark", "Dark theme", () => onTheme("dark"), { keywords: ["appearance"] }),
    ...action("light", "Light theme", () => onTheme("light"), { keywords: ["appearance"] }),
    ...(studio?.models ?? []).map((model): Command => ({
      id: `model-${model.id}`,
      group: "Models",
      label: model.name,
      ...(model.folder ? { detail: model.folder } : {}),
      ...(activeId ? { thumbnail: { packId: activeId, model } } : {}),
      run: () => studio!.openModel(model.id),
    })),
    ...(studio?.scenes ?? []).map((scene): Command => ({
      id: `scene-${scene.id}`,
      group: "Scenes",
      label: scene.name,
      ...(scene.id === studio!.activeSceneId ? { detail: "open" } : {}),
      run: () => studio!.openScene(scene.id),
    })),
    ...packs
      .filter((pack) => pack.id !== activeId)
      .map((pack): Command => ({
        id: `pack-${pack.id}`,
        group: "Packs",
        label: pack.name,
        detail: `${pack.readyCount} of ${pack.deliverableCount} ready`,
        run: () => packActions.onSelect(pack.id),
      })),
    ...(
      [
        ["appearance", "Appearance", ["theme", "dark", "light"]],
        ["shortcuts", "Keyboard shortcuts", ["keys", "help"]],
        ["profile", "Profile", ["license", "author", "name"]],
        ["about", "About CatKit", ["credits", "poly haven", "three.js"]],
      ] as const
    ).map(([section, label, keywords]): Command => ({
      id: `settings-${section}`,
      group: "Settings",
      label,
      keywords: [...keywords],
      ...(section === "appearance" ? { shortcut: shortcuts.settings } : {}),
      run: () => onSettings(section),
    })),
  ];
}

/**
 * A quiet confirmation, optionally with the way to its result; `busy` marks work in progress,
 * which stays until the work replaces or clears it.
 */
type Toast = string | { text: string; action?: { label: string; run(): void }; busy?: boolean };

/** As many models or copies as a remark takes. */
const maxPicks = 60;

const referenceCount = (pack: Pack) => pack.references.length + (pack.documents?.length ?? 0);

async function fileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

export function App() {
  const [packs, setPacks] = useState<PackSummary[]>([]);
  const [unreadable, setUnreadable] = useState<UnreadablePack[]>([]);
  // Why the library itself can't be opened, such as by a CatKit older than the one that saved it.
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [deleting, setDeleting] = useState<PackSummary>();
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [checkOpen, setCheckOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState<SettingsSection | null>(null);
  // Each request opens Settings afresh at its section, even while it is already open.
  const [settingsRequest, setSettingsRequest] = useState(0);
  const openSettingsAt = (section: SettingsSection) => {
    setSettingsOpen(section);
    setSettingsRequest((count) => count + 1);
  };
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);
  // One toast for the app and the studio, so two never sit in the same spot.
  const [toast, setToast] = useState<Toast | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [theme, setTheme] = useTheme();
  const studioCommands = useRef<StudioCommands | null>(null);

  const refreshList = useCallback(async () => {
    let found: Awaited<ReturnType<typeof window.catkit.scanPacks>>;
    try {
      found = await window.catkit.scanPacks();
    } catch (cause) {
      return setLibraryError(errorMessage(cause));
    }
    const next = found.packs;
    setLibraryError(null);
    setPacks(next);
    setUnreadable(found.unreadable);
    setActiveId((current) =>
      current && next.some((item) => item.id === current) ? current : (next[0]?.id ?? null),
    );
  }, []);

  useEffect(
    () =>
      window.catkit.onPackChanged((packId, tool) => {
        if (tool !== "delete_pack") return;
        if (packId === activeId) {
          setReleaseOpen(false);
          setCheckOpen(false);
        }
        void refreshList();
      }),
    [activeId, refreshList],
  );

  // The open pack's own reads keep its entry current without reading every pack again.
  const updateSummary = useCallback((pack: Pack) => {
    const summary = packSummary(pack);
    setPacks((current) => {
      const index = current.findIndex((item) => item.id === pack.id);
      const previous = current[index];
      if (
        !previous ||
        (Object.keys(summary) as (keyof PackSummary)[]).every(
          (key) => summary[key] === previous[key],
        )
      )
        return current;
      return current.map((item) => (item === previous ? summary : item)).sort(comparePackSummaries);
    });
  }, []);

  useEffect(() => {
    const open = async () => {
      const packId = await window.catkit.packToOpen();
      await refreshList();
      if (!packId) return;
      setReleaseOpen(false);
      setActiveId(packId);
    };
    const tryOpen = () => void open().catch((cause) => setError(errorMessage(cause)));
    tryOpen();
    return window.catkit.onOpenPack(tryOpen);
  }, [refreshList]);
  async function create(): Promise<void> {
    const pack = await window.catkit.createPack(newName);
    setCreateOpen(false);
    setNewName("");
    await refreshList();
    setActiveId(pack.id);
  }

  /** Shows how far a backup or restore is while it runs; the window stays usable. */
  async function withArchiveProgress<T>(work: () => Promise<T>): Promise<T> {
    const stop = window.catkit.onArchiveProgress(({ label, done, total }) =>
      setToast({
        text: `${label}: ${done.toLocaleString()} of ${total.toLocaleString()} files…`,
        busy: true,
      }),
    );
    try {
      return await work();
    } finally {
      stop();
      setToast((current) => (typeof current !== "string" && current?.busy ? null : current));
    }
  }

  async function backUp(packId: string): Promise<string | null> {
    const saved = await withArchiveProgress(() => window.catkit.exportBackup(packId));
    if (saved?.leftOut)
      setError(`Files were missing, so the backup was saved without ${saved.leftOut.join(", ")}.`);
    return saved?.file ?? null;
  }

  async function restoreBackup(): Promise<Pack | null> {
    const restored = await withArchiveProgress(() => window.catkit.restoreBackup());
    if (!restored) return null;
    const { pack, leftOut } = restored;
    await refreshList();
    setActiveId(pack.id);
    setReleaseOpen(false);
    if (leftOut)
      setError(`The backup was restored without what CatKit can't save: ${leftOut.join(", ")}.`);
    return pack;
  }

  const activePack = packs.find((pack) => pack.id === activeId);
  const showError = (cause: unknown) => setError(errorMessage(cause));
  const unreadableCount = unreadable.length;
  useEffect(() => {
    if (unreadableCount)
      setError(
        `${unreadableCount === 1 ? "1 pack" : `${unreadableCount} packs`} can't be read. All packs says why.`,
      );
  }, [unreadableCount]);
  // Without an open pack, the whole window says it.
  const shownError = error ?? (activeId ? libraryError : null);
  const packActions = {
    onSelect(id: string) {
      setReleaseOpen(false);
      setActiveId(id);
    },
    onAllPacks() {
      setProjectsOpen(true);
      void refreshList();
    },
    onCreate: () => setCreateOpen(true),
    onBackup: activePack
      ? () =>
          void backUp(activePack.id).then((destination) => {
            if (destination) setToast(`Backed up to ${destination}`);
          }, showError)
      : undefined,
    onRestore: () => void restoreBackup().catch(showError),
    onDelete: activePack ? () => setDeleting(activePack) : undefined,
  };
  const openSettings = () => openSettingsAt("appearance");
  const shortcutActions = useRef({ packActions, openSettings });
  shortcutActions.current = { packActions, openSettings };
  usePanelFocus();
  usePlaygroundRouter();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.defaultPrevented) return;
      const { packActions, openSettings } = shortcutActions.current;
      const key = event.key.toLowerCase();
      // Ctrl K opens command search anywhere, including while typing.
      // A native modal (the capture viewer) sits above everything, so search waits.
      if (key === "k" && !event.shiftKey) {
        if (!document.querySelector("dialog[open]")) setSearchOpen((open) => !open);
      } else if (key === ",") openSettings();
      // The rest belong to the studio, not to a dialog over it.
      else if (dialogOpen()) return;
      else if (key === "n" && !event.shiftKey) packActions.onCreate();
      else if (key === "o" && !event.shiftKey) packActions.onAllPacks();
      else if (
        key === "z" &&
        !typingTarget(event.target) &&
        // Scene undo belongs to the scene; the Model and Pack views have none.
        studioCommands.current?.view === "playground"
      ) {
        const studio = studioCommands.current;
        if (event.shiftKey ? studio?.canRedo : studio?.canUndo)
          if (event.shiftKey) studio?.redo();
          else studio?.undo();
      } else if (
        key === "g" &&
        !typingTarget(event.target) &&
        studioCommands.current?.view === "playground"
      ) {
        const studio = studioCommands.current;
        if (event.shiftKey) studio.ungroup?.();
        else studio.group?.();
      } else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (!toast || (typeof toast !== "string" && toast.busy)) return;
    const timeout = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timeout);
  }, [toast]);
  return (
    <div className="app-shell">
      <AppBar
        packs={packs}
        activePack={activePack}
        switcher={packActions}
        menus={{
          pack: packActions,
          onCheck: activeId ? () => setCheckOpen(true) : undefined,
          onReleases: activeId ? () => setReleaseOpen(true) : undefined,
          onSettings: openSettings,
          onShortcuts: () => openSettingsAt("shortcuts"),
          onAbout: () => openSettingsAt("about"),
          onSearch: () => setSearchOpen(true),
          studio: () => studioCommands.current,
          theme,
          onTheme: setTheme,
        }}
        onReadiness={activeId ? () => studioCommands.current?.showReadyModels() : undefined}
        onCheck={activeId ? () => setCheckOpen(true) : undefined}
        onReleases={activeId ? () => setReleaseOpen(true) : undefined}
        onSettings={openSettings}
      />
      <ViewErrorBoundary>
        {activeId ? (
          <Studio
            key={activeId}
            packId={activeId}
            onPackChanged={updateSummary}
            releaseOpen={releaseOpen}
            onCloseRelease={() => setReleaseOpen(false)}
            onOpenCheck={() => {
              setReleaseOpen(false);
              setCheckOpen(true);
            }}
            commands={studioCommands}
            setToast={setToast}
          />
        ) : libraryError ? (
          <div className="no-pack">
            <TriangleAlert size={34} />
            <h1>CatKit can't open your packs</h1>
            <p>{libraryError}</p>
            <button className="primary-button" onClick={() => void refreshList()}>
              Try again
            </button>
          </div>
        ) : (
          <div className="no-pack">
            <FolderPlus size={34} />
            <h1>{unreadable.length ? "None of your packs can be read" : "No packs yet"}</h1>
            {unreadable.length > 0 && (
              <button className="secondary-button" onClick={() => setProjectsOpen(true)}>
                See why
              </button>
            )}
            <button className="primary-button" onClick={() => setCreateOpen(true)}>
              New pack
            </button>
            <button
              className="secondary-button"
              title={restoreHelp}
              onClick={() =>
                void restoreBackup().catch((cause) =>
                  setError(cause instanceof Error ? cause.message : String(cause)),
                )
              }
            >
              <Upload size={16} /> Restore backup…
            </button>
          </div>
        )}
      </ViewErrorBoundary>
      {shownError && (
        <div className="global-error" role="alert">
          {shownError}
          <button
            aria-label="Dismiss error"
            onClick={() => (error ? setError(null) : setLibraryError(null))}
          >
            <X size={16} />
          </button>
        </div>
      )}
      <CommandSearch
        open={searchOpen}
        onOpenChange={setSearchOpen}
        commands={() =>
          commandIndex({
            studio: studioCommands.current,
            packs,
            activeId,
            packActions,
            onCheck: activeId ? () => setCheckOpen(true) : undefined,
            onReleases: activeId ? () => setReleaseOpen(true) : undefined,
            onSettings: openSettingsAt,
            onTheme: setTheme,
          })
        }
      />
      {toast && (
        <div className="toast" role="status">
          {typeof toast !== "string" && toast.busy ? (
            <LoaderCircle size={16} className="spin" aria-hidden="true" />
          ) : (
            <Check size={16} />
          )}
          <span>{typeof toast === "string" ? toast : toast.text}</span>
          {typeof toast !== "string" && toast.action && (
            <button
              type="button"
              className="toast-action"
              onClick={() => {
                toast.action?.run();
                setToast(null);
              }}
            >
              {toast.action.label}
            </button>
          )}
          <button
            type="button"
            className="toast-close"
            aria-label="Dismiss"
            onClick={() => setToast(null)}
          >
            <X size={16} />
          </button>
        </div>
      )}
      <AgentViewport />
      <StoreImagesRunner />
      {checkOpen && activePack && (
        <PackCheckDialog
          packId={activePack.id}
          packName={activePack.name}
          onClose={() => setCheckOpen(false)}
        />
      )}
      {deleting && (
        <DeletePackDialog
          pack={deleting}
          onClose={() => setDeleting(undefined)}
          onDeleted={refreshList}
        />
      )}
      {projectsOpen && (
        <ProjectManager
          packs={packs}
          unreadable={unreadable}
          activeId={activeId}
          onSelect={packActions.onSelect}
          onToggleFavorite={async (id, favorite) => {
            await window.catkit.setPackFavorite(id, favorite);
            await refreshList();
          }}
          onCreate={() => setCreateOpen(true)}
          onBackup={activePack ? () => backUp(activePack.id) : undefined}
          onRestore={restoreBackup}
          onClose={() => setProjectsOpen(false)}
        />
      )}
      {settingsOpen && (
        <SettingsDialog
          key={settingsRequest}
          section={settingsOpen}
          theme={theme}
          onTheme={setTheme}
          onClose={() => setSettingsOpen(null)}
        />
      )}
      {createOpen && (
        <Modal label="New project" onClose={() => setCreateOpen(false)}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void create().catch(showError);
            }}
          >
            <div className="modal-icon">
              <FolderPlus size={23} />
            </div>
            <h2>New project</h2>
            <label htmlFor="pack-name">Project name</label>
            <input
              id="pack-name"
              autoFocus
              placeholder="e.g. Cozy forest village"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
            />
            <div className="modal-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </button>
              <button className="primary-button" type="submit">
                Create project <ChevronRight size={16} />
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

function Studio({
  packId,
  onPackChanged,
  releaseOpen,
  onCloseRelease,
  onOpenCheck,
  commands,
  setToast,
}: {
  commands: { current: StudioCommands | null };
  /** Shows a toast in the app's one toast spot. */
  setToast: Dispatch<SetStateAction<Toast | null>>;
  packId: string;
  /** The pack as just read or saved, for its entry in the project list. */
  onPackChanged(pack: Pack): void;
  releaseOpen: boolean;
  onCloseRelease(): void;
  onOpenCheck(): void;
}) {
  const [pack, setPack] = useState<Pack | null>(null);
  // Every read is all new objects. What didn't change keeps its identity here, so what's
  // memoised on it stays valid, and a read that changed nothing renders nothing.
  const showPack = useCallback(
    (next: Pack) => {
      setPack((current) => (current ? shareUnchanged(current, next) : next));
      onPackChanged(next);
    },
    [onPackChanged],
  );
  const [mode, setMode] = useState<"model" | "playground">("playground");
  const [panel, setPanel] = useState<"context" | "pack">("context");
  const [activeSceneId, setActiveSceneId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(`catkit.active-scene:${packId}`);
    } catch {
      return null;
    }
  });
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  // The selected scene objects; the last one is where a Shift-click range starts.
  const [selectedObjectIds, setSelectedObjectIds] = useState<string[]>([]);
  const [draggingModelId, setDraggingModelId] = useState<string | null>(null);
  const [newModelName, setNewModelName] = useState("");
  const [addModelOpen, setAddModelOpen] = useState(false);
  // Array… for the selection: the spacing it suggests, while open.
  const [arrayOpen, setArrayOpen] = useState<{ spacing: number } | null>(null);
  const [shotOpen, setShotOpen] = useState(false);
  const [captureSceneFilter, setCaptureSceneFilter] = useState("all");
  const [captureSize, setCaptureSize] = useState("1600x1200");
  const [trayTab, setTrayTab] = useState<"models" | "captures" | "references">("models");
  const [modelFilters, setModelFilters] = useState<ModelTrayFilters>(() => {
    let status: StatusFilter = "all";
    try {
      status = (localStorage.getItem(`catkit.tray-status:${packId}`) as StatusFilter) ?? "all";
    } catch {
      /* Filtering still works without browser storage. */
    }
    return { query: "", folder: null, status };
  });
  // The models dragged with the card under the pointer; kept until the drop is placed.
  const draggedModels = useRef<string[]>([]);
  // What goes along with the next remark: models sent from the tray, else the selection in the
  // scene, unless it was left out.
  const [sentModels, setSentModels] = useState<RemarkPick[] | null>(null);
  const [leftOut, setLeftOut] = useState("");
  const remarkField = useRef<HTMLTextAreaElement>(null);
  // Where a remark was made, while the view goes there.
  const [remarkCamera, setRemarkCamera] = useState<NonNullable<Remark["view"]>["camera"]>();
  const [error, setError] = useState<string | null>(null);
  const [annotation, setAnnotation] = useState<AnnotationDraft | null>(null);
  const [scenePreview, setScenePreview] = useState<SceneSettingsPatch | null>(null);
  // Colours shown on copies while a picker is dragged, before they are saved.
  const [colorPreview, setColorPreview] = useState<{
    ids: string[];
    edit: InstanceColorEdit;
  } | null>(null);
  const viewport = useRef<ViewportHandle>(null);
  // Checks a pack read for scene changes made by a known source; set once the editor exists.
  const observeScenes = useRef<((read: Pack, source?: ChangeSource) => void) | null>(null);
  const modelInput = useRef<HTMLInputElement>(null);
  const layout = useRef<LayoutControls | null>(null);
  useEffect(
    () => () => {
      commands.current = null;
    },
    [commands],
  );

  useEffect(() => {
    if (!activeSceneId) return;
    try {
      localStorage.setItem(`catkit.active-scene:${packId}`, activeSceneId);
    } catch {
      /* Scene switching still works without browser storage. */
    }
  }, [packId, activeSceneId]);

  // Agents' changes arrive in bursts: one read serves every reload asked for while another
  // is in flight. The tool that made a change names it for the undo history. A read only
  // an agent's change asked for renders as a transition: re-rendering the studio takes over 100 ms, and React splits it
  // between the viewport's frames. The user's own actions still show at once.
  const reload = useMemo(
    () =>
      namedReads(
        () => readPack(packId),
        (read, source) => observeScenes.current?.(read, source),
        (next, background) => {
          const show = () => {
            showPack(next);
            setSelectedModelId((current) =>
              current && next.models.some((model) => model.id === current)
                ? current
                : (next.models[0]?.id ?? null),
            );
          };
          if (background) startTransition(show);
          else show();
        },
      ),
    [packId, showPack],
  );

  useEffect(() => {
    void reload();
  }, [reload]);
  useEffect(() => {
    return window.catkit.onPackChanged((changed, tool) => {
      if (changed === packId && tool !== "delete_pack")
        void reload(tool ? { label: toolEditLabel(tool) } : undefined, true);
    });
  }, [packId, reload]);
  // The viewport shows the remark's scene or model by now, so its camera is the last to move it.
  useEffect(() => {
    if (!remarkCamera) return;
    viewport.current?.look(remarkCamera);
    setRemarkCamera(undefined);
  }, [remarkCamera]);
  useEffect(() => {
    try {
      localStorage.setItem(`catkit.tray-status:${packId}`, modelFilters.status);
    } catch {
      /* The status filter only lasts for this session without browser storage. */
    }
  }, [packId, modelFilters.status]);
  useEffect(() => {
    if (
      modelFilters.folder !== null &&
      pack &&
      !pack.models.some((item) => inFolder(item, modelFilters.folder))
    )
      setModelFilters((current) => ({ ...current, folder: null }));
  }, [modelFilters.folder, pack]);

  const activeScene = pack?.scenes.find((scene) => scene.id === activeSceneId) ?? pack?.scenes[0];
  usePlaygroundAgent(
    packId,
    viewport,
    (next, sceneId, source) => {
      // An agent's save shown here is named before the history sees it unnamed.
      if (source) observeScenes.current?.(next, source);
      showPack(next);
      setActiveSceneId(sceneId);
      showView("playground");
    },
    (next, modelId) => {
      showPack(next);
      setSelectedModelId(modelId);
      showView("model");
    },
  );
  const sceneEditor = useSceneEditor(packId, activeScene?.id, pack, showPack);
  observeScenes.current = sceneEditor.observe;

  if (!pack) return <div className="studio-loading">Opening pack…</div>;
  const selectedModel = pack.models.find((model) => model.id === selectedModelId);
  const scene = activeScene!;
  const settingsScene = scenePreview ? applySceneSettings(scene, scenePreview) : scene;
  const viewScene = colorPreview
    ? {
        ...settingsScene,
        objects: recolorObjects(settingsScene.objects, colorPreview.ids, colorPreview.edit),
      }
    : settingsScene;
  // In the order they were picked, so a Shift-click runs from the last one; ids of
  // objects removed elsewhere drop out here.
  const sceneObjects = new Map(scene.objects.map((item) => [item.id, item]));
  const selectedObjects = selectedObjectIds.flatMap((id) => sceneObjects.get(id) ?? []);
  const selectedObject = selectedObjects.length === 1 ? selectedObjects[0] : undefined;
  const selectionIds = selectedObjects.map((item) => item.id);
  // Forget objects that left the scene, so an undo that brings one back doesn't
  // select it again.
  if (selectionIds.length !== selectedObjectIds.length) setSelectedObjectIds(selectionIds);
  const selectedGroup = scene.groups?.find(
    (group) =>
      selectedObjects.length > 0 &&
      selectedObjects.every((item) => item.groupId === group.id) &&
      scene.objects.filter((item) => item.groupId === group.id).length === selectedObjects.length,
  );

  const view: StudioView = panel === "pack" ? "pack" : mode;
  function showView(next: StudioView): void {
    if (next === "pack") {
      setPanel("pack");
      return;
    }
    setPanel("context");
    setMode(next);
  }
  function showModel(): void {
    showView("model");
  }
  const openModel = (id: string) => {
    setSelectedModelId(id);
    showModel();
  };

  const selectionKey = `${mode}:${selectionIds.join()}`;
  const selectionPicks = (): RemarkPick[] =>
    selectedObjects.flatMap(({ id, modelId }) => {
      const model = pack.models.find((item) => item.id === modelId);
      return model ? [{ modelId, model: model.name.slice(0, 200), objectId: id }] : [];
    });
  const picked =
    sentModels ?? (mode === "playground" && leftOut !== selectionKey ? selectionPicks() : []);
  const picks = picked.slice(0, maxPicks);
  /** Opens the remark field about the selection, or about these models. */
  function startRemark(models?: PackModel[]): void {
    setSentModels(
      models?.map(({ id, name }) => ({ modelId: id, model: name.slice(0, 200) })) ?? null,
    );
    setLeftOut("");
    remarkField.current?.focus();
  }
  function currentView(): NewRemark["view"] {
    const camera = viewport.current?.camera() ?? undefined;
    if (mode === "playground")
      return { kind: "scene", sceneId: scene.id, scene: scene.name.slice(0, 200), camera };
    return (
      selectedModel && {
        kind: "model",
        modelId: selectedModel.id,
        model: selectedModel.name.slice(0, 200),
        revisionId: selectedModel.selectedRevisionId ?? undefined,
        camera,
      }
    );
  }
  async function sendRemark(text: string): Promise<void> {
    const marks = annotation?.marks.length ? annotation.marks : undefined;
    const picture =
      marks && annotation && (await renderAnnotatedImage(annotation.image, marks, 1600));
    await window.catkit.addRemark(
      packId,
      {
        text,
        view: marks ? annotation?.view : currentView(),
        marks: marks && remarkMarks(marks),
        picks,
      },
      picture ? Uint8Array.from(atob(picture), (char) => char.charCodeAt(0)) : undefined,
    );
    setAnnotation(null);
    setSentModels(null);
  }
  /** Brings back what the person looked at when they made a remark. */
  function showRemark(about: NonNullable<Remark["view"]>): void {
    if (about.kind === "scene") {
      if (!pack?.scenes.some(({ id }) => id === about.sceneId))
        return setToast(`${about.scene} is no longer in this pack`);
      if (about.sceneId !== scene.id) setSelectedObjectIds([]);
      setActiveSceneId(about.sceneId);
      showView("playground");
    } else {
      if (!pack?.models.some(({ id }) => id === about.modelId))
        return setToast(`${about.model} is no longer in this pack`);
      openModel(about.modelId);
    }
    setAnnotation(null);
    setRemarkCamera(about.camera);
  }
  commands.current = {
    view,
    showView,
    inspectorOpen: layout.current?.inspectorOpen ?? false,
    toggleInspector: () => layout.current?.toggleInspector(),
    assetsOpen: layout.current?.trayOpen ?? true,
    toggleAssets: () => layout.current?.toggleTray(),
    canUndo: !!sceneEditor.status.undo && !sceneEditor.status.busy,
    canRedo: !!sceneEditor.status.redo && !sceneEditor.status.busy,
    undoLabel: sceneEditor.status.undo,
    redoLabel: sceneEditor.status.redo,
    undo: () => void withError(undo),
    redo: () => void withError(redo),
    group: selectionIds.length ? groupSelection : undefined,
    align: selectionIds.length > 1 ? alignSelection : undefined,
    distribute: selectionIds.length > 2 ? distributeSelection : undefined,
    array: selectionIds.length ? openArray : undefined,
    ungroup: selectedObjects.some((item) => item.groupId) ? ungroupSelection : undefined,
    frame: (all) => viewport.current?.frame(all),
    capture: () => void withError(capture),
    annotate: () => void withError(async () => annotate()),
    newModel: () => setAddModelOpen(true),
    importModel: () => modelInput.current?.click(),
    models: pack.models,
    openModel,
    scenes: pack.scenes,
    activeSceneId: scene.id,
    openScene(id) {
      setActiveSceneId(id);
      setSelectedObjectIds([]);
      showView("playground");
    },
    writeRemark: () => remarkField.current?.focus(),
    showReadyModels() {
      setTrayTab("models");
      setModelFilters((current) => ({ ...current, status: "ready" }));
      if (!layout.current?.trayOpen) layout.current?.toggleTray();
    },
  };

  // The user's own steps undo quietly; taking back one the agent made says which it was.
  async function undo(): Promise<void> {
    const label = await sceneEditor.undo();
    if (label && madeElsewhere(label)) setToast(`Undid ${label}`);
  }
  async function redo(): Promise<void> {
    const label = await sceneEditor.redo();
    if (label && madeElsewhere(label)) setToast(`Redid ${label}`);
  }

  async function withError(work: () => Promise<void>): Promise<void> {
    try {
      setError(null);
      await work();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function handleFiles(files: FileList | File[], intoSelected = false): Promise<void> {
    try {
      await importFiles(files, intoSelected);
    } finally {
      // Work that failed takes its progress toast with it; the error says why.
      setToast((current) => (typeof current !== "string" && current?.busy ? null : current));
    }
  }

  async function importFiles(files: FileList | File[], intoSelected: boolean): Promise<void> {
    for (const file of Array.from(files)) {
      if (/\.(fbx|gltf|vox)$/i.test(file.name)) {
        setToast({ text: `Converting ${file.name}…`, busy: true });
        const { missingTextures } = await window.catkit.importConverted(
          packId,
          intoSelected ? selectedModelId : null,
          file.name.replace(/\.(fbx|vox)$/i, ""),
          file,
        );
        setToast(
          missingTextures.length
            ? `Imported ${file.name} · missing textures: ${missingTextures.join(", ")}`
            : `Imported ${file.name}`,
        );
        continue;
      }
      if (documentKind(file.name)) {
        setToast({ text: `Adding ${file.name}…`, busy: true });
        await importDocument(packId, file, (page, pageCount) =>
          setToast({ text: `Reading ${file.name}: page ${page} of ${pageCount}…`, busy: true }),
        );
        setToast(`Added document: ${file.name}`);
        continue;
      }
      const base64 = await fileBase64(file);
      if (file.type.startsWith("image/")) {
        if (intoSelected && selectedModelId) {
          await window.catkit.addModelReference(
            packId,
            selectedModelId,
            file.name,
            base64,
            file.type,
          );
        } else {
          await window.catkit.addReference(packId, file.name, base64, file.type);
        }
        setToast(`Added reference: ${file.name}`);
      } else if (file.name.toLowerCase().endsWith(".glb")) {
        await window.catkit.importModel(
          packId,
          intoSelected ? selectedModelId : null,
          file.name.replace(/\.glb$/i, ""),
          base64,
        );
        setToast(`Imported ${file.name}`);
      } else throw new Error("Use a PNG, JPEG, WebP, GLB, FBX, VOX, Markdown or PDF file.");
    }
    await reload();
  }

  async function addModel(): Promise<void> {
    if (!newModelName.trim()) return;
    const model = await window.catkit.addModel(packId, newModelName);
    setNewModelName("");
    setAddModelOpen(false);
    await reload();
    setSelectedModelId(model.id);
    showModel();
  }

  async function addToScene(
    modelId: string,
    position?: [number, number, number],
    snap?: Snap,
  ): Promise<void> {
    const target = pack?.models.find((model) => model.id === modelId);
    if (!target || !selectedRevision(target))
      throw new Error("This model needs a GLB before it can be placed.");
    const objectId = crypto.randomUUID();
    await sceneEditor.edit(
      (current) => ({
        ...current,
        objects: [
          ...current.objects,
          {
            id: objectId,
            modelId,
            position: position ?? [
              (current.objects.length % 4) * 2 - 3,
              0,
              -Math.floor(current.objects.length / 4) * 2,
            ],
            rotation: [0, 0, 0],
            scale: 1,
            ...snap,
          },
        ],
      }),
      "Add model",
    );
    setMode("playground");
    setSelectedObjectIds([objectId]);
  }

  /** Places several models side by side around `center` (or the scene's camera target) as one undo step. */
  async function addManyToScene(
    modelIds: string[],
    center?: [number, number, number],
  ): Promise<void> {
    const models = modelIds.flatMap((id) => {
      const model = pack?.models.find((item) => item.id === id);
      return model && selectedRevision(model) ? [model] : [];
    });
    if (!models.length) throw new Error("These models need a GLB before they can be placed.");
    if (models.length === 1) return addToScene(models[0].id, center);
    const footprints = await viewport.current?.footprints(models.map((model) => model.id));
    if (!footprints) throw new Error("The viewport is not ready.");
    const placed = models.filter((model) => footprints.has(model.id));
    const target = center ?? scene.cameraTarget ?? [0, 0, 0];
    const ids = placed.map(() => crypto.randomUUID());
    const slots = spreadPositions(
      placed.map((model) => footprints.get(model.id)!),
      [target[0], target[2]],
    );
    await sceneEditor.edit(
      (current) => ({
        ...current,
        objects: [
          ...current.objects,
          ...placed.map((model, index) => {
            const [x, z] = slots[index];
            const y =
              groundSurfaceHeightAt(current.terrain, x, z) + footprints.get(model.id)!.bottom;
            return {
              id: ids[index]!,
              modelId: model.id,
              position: [x, y, z] as [number, number, number],
              rotation: [0, 0, 0] as [number, number, number],
              scale: 1,
            };
          }),
        ],
      }),
      "Add models",
    );
    showView("playground");
    // Selected together, so they can be moved as a set straight away.
    setSelectedObjectIds(ids);
    const skipped = modelIds.length - placed.length;
    setToast(
      `Added ${placed.length} models to ${scene.name}${skipped ? ` · ${skipped} without a GLB skipped` : ""}`,
    );
  }

  async function focusObject(id: string): Promise<void> {
    const focusDistance = viewport.current?.focusDistance(id);
    const camera = viewport.current?.camera();
    if (focusDistance == null || !camera) throw new Error("Wait for this model to finish loading.");
    await sceneEditor.edit(
      (current) => ({
        ...current,
        camera: camera.position,
        cameraTarget: camera.target,
        cameraProjection: camera.projection,
        cameraFov: camera.fov,
        ...(camera.viewHeight !== undefined ? { cameraViewHeight: camera.viewHeight } : {}),
        postprocessing: {
          ...current.postprocessing,
          enabled: true,
          depthOfField: true,
          focusDistance,
        },
      }),
      "Focus camera",
    );
  }

  /** Changes the scene for the selected objects, as one undo step called `label`. */
  function editSelection(
    change: (scene: PlaygroundScene, ids: string[]) => PlaygroundScene,
    label: string,
  ) {
    const ids = selectionIds;
    if (!ids.length) return Promise.resolve();
    return sceneEditor.edit((current) => change(current, ids), label);
  }
  function duplicateSelection(): void {
    void withError(async () => {
      let copies: string[] = [];
      await editSelection((current, ids) => {
        const result = duplicateObjects(current, ids);
        copies = result.ids;
        return result.scene;
      }, "Duplicate");
      setSelectedObjectIds(copies);
    });
  }
  function toggleSelectionHidden(): void {
    void withError(() =>
      editSelection((current, ids) => setObjectsHidden(current, ids), "Hide or show"),
    );
  }
  function removeSelection(): void {
    void withError(async () => {
      await editSelection(removeObjects, "Remove from scene");
      setSelectedObjectIds([]);
    });
  }
  function groupSelection(): void {
    void withError(() =>
      editSelection((current, ids) => groupObjects(current, ids).scene, "Group"),
    );
  }
  function ungroupSelection(): void {
    void withError(() => editSelection(ungroupObjects, "Ungroup"));
  }
  /** The selected objects' world boxes, from their models' loaded bounds. */
  async function selectionBoxes(): Promise<(object: SceneObject) => BoundingBox> {
    const footprints = await viewport.current?.footprints([
      ...new Set(selectedObjects.map((item) => item.modelId)),
    ]);
    if (!footprints) throw new Error("The viewport is not ready.");
    return (object) => objectBox(object, footprints.get(object.modelId)?.box);
  }
  function alignSelection(axis: Axis, to: AlignTo): void {
    const label = alignCommands.find((item) => item.axis === axis && item.to === to)!.label;
    void withError(async () => {
      const boxes = await selectionBoxes();
      await editSelection((current, ids) => alignObjects(current, ids, axis, to, boxes), label);
    });
  }
  function distributeSelection(axis: Axis): void {
    const label = distributeCommands.find((item) => item.axis === axis)!.label;
    void withError(async () => {
      const boxes = await selectionBoxes();
      await editSelection((current, ids) => distributeObjects(current, ids, axis, boxes), label);
    });
  }
  function openArray(): void {
    void withError(async () => {
      const boxes = await selectionBoxes();
      const sides = selectedObjects.map(boxes);
      const width =
        Math.max(...sides.map((box) => box.max[0])) - Math.min(...sides.map((box) => box.min[0]));
      setArrayOpen({ spacing: suggestedSpacing(width) });
    });
  }
  function makeArray({ layout, jitter, group }: ArrayRequest): void {
    setArrayOpen(null);
    const name = `${selectionLabel()} ${{ row: "row", grid: "grid", circle: "ring" }[layout.shape]}`;
    void withError(async () => {
      let copies: string[] = [];
      await editSelection((current, ids) => {
        const result = arrayObjects(current, ids, layout, {
          jitter,
          ...(group ? { group: name.slice(0, 80) } : {}),
        });
        copies = result.ids;
        return result.scene;
      }, "Array");
      // The set and its copies stay selected, to move or group together.
      setSelectedObjectIds((current) => [...current, ...copies]);
    });
  }
  /** The selection as the task bar names it: a model, a group or a count. */
  function selectionLabel(): string {
    if (selectedObject)
      return pack?.models.find((item) => item.id === selectedObject.modelId)?.name ?? "Object";
    return selectedGroup?.name ?? `${selectedObjects.length} objects`;
  }

  /** Saves the view as a shot, over the one of its name, as one undo step. */
  async function saveShot({ world, ...shot }: ShotRequest): Promise<void> {
    const camera = viewport.current?.camera();
    if (!camera) throw new Error("The viewport is not ready.");
    let saved: SceneShot | undefined;
    await sceneEditor.edit((current) => {
      const put = putShot(current, { ...shot, camera });
      saved = put.shot;
      return put.scene;
    }, "Save shot");
    if (world && saved) await makeWorld(saved, true);
  }
  /** A model the scene doesn't hold stands where the shot looks, on the ground. */
  async function makeWorld({ id: shotId, camera }: SceneShot, use: boolean): Promise<void> {
    const [x, , z] = camera.target;
    await window.catkit.updatePack(packId, {
      world: use ? { sceneId: scene.id, shotId, at: [x, 0, z] } : null,
    });
    await reload();
  }

  async function capture(): Promise<void> {
    const camera = viewport.current?.camera();
    const [width, height] = captureSize.split("x").map(Number);
    const png = await (captureSize === "viewport"
      ? viewport.current?.capture()
      : viewport.current?.capture(width, height));
    if (!png) throw new Error("The viewport is not ready.");
    if (mode === "playground" && camera) {
      await sceneEditor.edit(
        (current) => ({
          ...current,
          camera: camera.position,
          cameraTarget: camera.target,
          cameraProjection: camera.projection,
          cameraFov: camera.fov,
          ...(camera.viewHeight !== undefined ? { cameraViewHeight: camera.viewHeight } : {}),
        }),
        "Save camera",
      );
    }
    await window.catkit.saveCapture(packId, png, mode === "playground" ? scene.id : undefined);
    await reload();
    setToast({
      text: "Capture saved to Captures",
      action: {
        label: "Show",
        run() {
          setTrayTab("captures");
          if (!layout.current?.trayOpen) layout.current?.toggleTray();
        },
      },
    });
  }

  async function annotate(): Promise<void> {
    if (annotation) {
      setAnnotation(null);
      return;
    }
    // The view as it was asked for, before the capture's wait lets the camera move.
    const camera = viewport.current?.camera() ?? null;
    const view = currentView();
    const image = await viewport.current?.capture();
    if (!image) throw new Error("The viewport is not ready.");
    setAnnotation({
      image,
      cameraKey: JSON.stringify(camera),
      view,
      marks: [],
    });
  }

  return (
    <>
      <div className="studio-workspace">
        <StudioPanelLayout
          controls={layout}
          trayLabel={`Assets · ${pack.models.length} models`}
          rail={(inspector) => (
            <InspectorRail view={view} onView={showView} inspector={inspector} />
          )}
          left={
            <LibraryPanel
              pack={pack}
              view={view}
              context={
                <>
                  <ContextInspector
                    pack={pack}
                    mode={mode}
                    model={selectedModel}
                    scene={scene}
                    selectedObjects={selectedObjects}
                    onChanged={() => void reload()}
                    onAddModel={() => setAddModelOpen(true)}
                    onImportVersion={() => modelInput.current?.click()}
                    onSelectObjects={setSelectedObjectIds}
                    onDuplicateSelection={duplicateSelection}
                    onToggleSelectionHidden={toggleSelectionHidden}
                    onRemoveSelection={removeSelection}
                    onGroupSelection={groupSelection}
                    onUngroupSelection={ungroupSelection}
                    onFocusObject={focusObject}
                    onPlaceObject={async (id) => {
                      const position = viewport.current?.groundedPosition(id);
                      if (!position) throw new Error("Wait for this model to finish loading.");
                      await sceneEditor.edit(
                        (current) => ({
                          ...current,
                          objects: current.objects.map((object) =>
                            object.id === id ? { ...object, position } : object,
                          ),
                        }),
                        "Place on ground",
                      );
                    }}
                    onEditScene={sceneEditor.edit}
                    onPreviewScene={setScenePreview}
                    onPreviewColors={setColorPreview}
                    scenePicker={
                      <ScenePicker
                        packId={pack.id}
                        scenes={pack.scenes}
                        activeScene={scene}
                        onSelect={(id) => {
                          setActiveSceneId(id);
                          setSelectedObjectIds([]);
                        }}
                        onCreated={(next, id) => {
                          showPack(next);
                          setActiveSceneId(id);
                          setSelectedObjectIds([]);
                        }}
                        onRename={(name) =>
                          sceneEditor.edit((current) => ({ ...current, name }), "Rename scene")
                        }
                      />
                    }
                  />
                </>
              }
              onPackChanged={() => void reload()}
            />
          }
          stage={
            <main className="studio-main" data-panel-region="viewport" tabIndex={-1}>
              <div className="viewport-frame">
                <StudioViewport
                  ref={viewport}
                  pack={pack}
                  mode={mode}
                  model={selectedModel}
                  scene={viewScene}
                  selectedObjectIds={selectionIds}
                  draggingModelId={draggingModelId}
                  onPick={(id, additive) =>
                    setSelectedObjectIds(pickObject(scene, selectionIds, id, additive))
                  }
                  onTransform={(changes) =>
                    sceneEditor.edit((current) => {
                      const moved = new Map(changes.map((change) => [change.id, change.transform]));
                      if (
                        [...moved.keys()].some(
                          (id) => !current.objects.some((item) => item.id === id),
                        )
                      )
                        throw new Error("This object is no longer in the scene.");
                      return {
                        ...current,
                        objects: current.objects.map((item) => {
                          const transform = moved.get(item.id);
                          return transform ? { ...item, ...transform } : item;
                        }),
                      };
                    }, "Transform")
                  }
                  cameraMenu={
                    mode === "playground" && (
                      <ShotsMenu
                        shots={scene.shots ?? []}
                        worldShotId={
                          pack.world?.sceneId === scene.id ? pack.world.shotId : undefined
                        }
                        onLook={({ film, ...shot }) =>
                          film
                            ? viewport.current?.playFilm({ ...shot, film })
                            : viewport.current?.look(shot.camera)
                        }
                        onUpdate={({ name, width, height }) =>
                          void withError(() => saveShot({ name, width, height, world: false }))
                        }
                        onWorld={(shot, use) => void withError(() => makeWorld(shot, use))}
                        onRemove={({ id }) =>
                          void withError(() =>
                            sceneEditor.edit((current) => removeShot(current, id), "Remove shot"),
                          )
                        }
                        onSave={() => setShotOpen(true)}
                      />
                    )
                  }
                  canUndo={!!sceneEditor.status.undo && !sceneEditor.status.busy}
                  canRedo={!!sceneEditor.status.redo && !sceneEditor.status.busy}
                  onUndo={() => void withError(undo)}
                  onRedo={() => void withError(redo)}
                  onDelete={removeSelection}
                  onDropModel={(modelId, position, snap) => {
                    const group = draggedModels.current;
                    void withError(() =>
                      group.length > 1 && group.includes(modelId)
                        ? addManyToScene(group, position)
                        : addToScene(modelId, position, snap),
                    );
                  }}
                  onDropFile={(file) => void withError(() => handleFiles([file], mode === "model"))}
                >
                  {mode === "playground" &&
                    !scene.objects.length &&
                    pack.models.length > 0 &&
                    !annotation && (
                      <p className="viewport-empty-note">
                        Drag models up from the Models panel, or ask your agent to arrange them.
                      </p>
                    )}
                  {mode === "playground" &&
                    selectedObjects.length > 0 &&
                    !annotation &&
                    (() => {
                      const models = [
                        ...new Set(selectedObjects.map((item) => item.modelId)),
                      ].flatMap((id) => pack.models.find((item) => item.id === id) ?? []);
                      const first = models[0];
                      return (
                        first && (
                          <SelectionTaskBar
                            packId={pack.id}
                            models={models}
                            label={selectionLabel()}
                            hidden={selectedObjects.every((item) => item.hidden === true)}
                            grouped={selectedObjects.some((item) => item.groupId)}
                            onOpenModel={
                              models.length === 1
                                ? () => {
                                    setSelectedModelId(first.id);
                                    showModel();
                                  }
                                : undefined
                            }
                            onDuplicate={duplicateSelection}
                            onToggleHidden={toggleSelectionHidden}
                            onGroup={groupSelection}
                            onUngroup={ungroupSelection}
                            onFrame={() => viewport.current?.frame()}
                            onSend={() => startRemark()}
                            onFocus={
                              selectedObject
                                ? () => void withError(() => focusObject(selectedObject.id))
                                : undefined
                            }
                            onRemove={removeSelection}
                            onAlign={selectedObjects.length > 1 ? alignSelection : undefined}
                            onDistribute={
                              selectedObjects.length > 2 ? distributeSelection : undefined
                            }
                            onArray={openArray}
                          />
                        )
                      );
                    })()}
                </StudioViewport>
                <div className="viewport-actions" role="group" aria-label="View actions">
                  <button
                    type="button"
                    aria-label="Draw on this view"
                    aria-pressed={!!annotation}
                    title={
                      annotation
                        ? "Discard the marks and return to the live view"
                        : "Draw on this view to show your agent what to change"
                    }
                    onClick={() => void withError(async () => annotate())}
                  >
                    <PenLine size={15} aria-hidden="true" /> <span>Draw</span>
                  </button>
                  <span className="viewport-capture">
                    <button
                      type="button"
                      aria-label="Capture"
                      title="Save this view to Captures"
                      onClick={() => void withError(capture)}
                    >
                      <Camera size={15} aria-hidden="true" /> <span>Capture</span>
                    </button>
                    <Select value={captureSize} onValueChange={(value) => setCaptureSize(value)}>
                      <SelectTrigger aria-label="Capture resolution" title="Capture resolution">
                        <SelectValue>
                          {captureSize === "viewport" ? "Viewport" : captureSize.replace("x", "×")}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="viewport">Viewport size</SelectItem>
                        <SelectItem value="1600x1200">1600 × 1200</SelectItem>
                        <SelectItem value="1920x1080">1920 × 1080</SelectItem>
                        <SelectItem value="2048x2048">2048 × 2048</SelectItem>
                        <SelectItem value="3840x2160">3840 × 2160</SelectItem>
                      </SelectContent>
                    </Select>
                  </span>
                </div>
                {annotation && (
                  <AnnotationLayer
                    image={annotation.image}
                    marks={annotation.marks}
                    onChange={(marks) =>
                      setAnnotation((current) => current && { ...current, marks })
                    }
                    onClose={() => setAnnotation(null)}
                    probe={(points) =>
                      JSON.stringify(viewport.current?.camera() ?? null) === annotation.cameraKey
                        ? (viewport.current?.probe(points) ?? null)
                        : null
                    }
                  />
                )}
              </div>
            </main>
          }
          tray={({ collapse, collapsed }) => {
            const tabs = (
              <div className="tray-tabs" role="tablist" aria-label="Assets">
                {(
                  [
                    ["models", "Models", pack.models.length],
                    ["captures", "Captures", pack.captures.length],
                    ["references", "References", referenceCount(pack)],
                  ] as const
                ).map(([id, label, count]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={trayTab === id}
                    className={trayTab === id ? "active" : ""}
                    onClick={() => setTrayTab(id)}
                  >
                    {label} <span>{count}</span>
                  </button>
                ))}
              </div>
            );
            const actions = (
              <>
                {trayTab === "captures" && (
                  <Select value={captureSceneFilter} onValueChange={setCaptureSceneFilter}>
                    <SelectTrigger
                      className="capture-scene-filter"
                      aria-label="Filter captures by scene"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All scenes</SelectItem>
                      {pack.scenes.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.name}
                        </SelectItem>
                      ))}

                      <SelectItem value="unassigned">Unassigned</SelectItem>
                    </SelectContent>
                  </Select>
                )}
                {trayTab === "models" && (
                  <DropMenu label="Add" icon={<Plus size={15} aria-hidden="true" />}>
                    {(close) => (
                      <>
                        <DropMenuItem
                          icon={<Box size={15} />}
                          onSelect={() => {
                            close();
                            setAddModelOpen(true);
                          }}
                        >
                          New model…
                        </DropMenuItem>
                        <DropMenuItem
                          icon={<Upload size={15} />}
                          onSelect={() => {
                            close();
                            modelInput.current?.click();
                          }}
                        >
                          Import GLB, FBX or VOX…
                        </DropMenuItem>
                        <DropMenuHeading>Sample models · Kenney Fantasy Town, CC0</DropMenuHeading>
                        {sampleFixtures.map((fixture) => (
                          <DropMenuItem
                            key={fixture.file}
                            icon={<Cuboid size={15} />}
                            onSelect={() => {
                              close();
                              void withError(async () => {
                                await window.catkit.addFixture(pack.id, fixture.file);
                                await reload();
                              });
                            }}
                          >
                            {fixture.name}
                          </DropMenuItem>
                        ))}
                      </>
                    )}
                  </DropMenu>
                )}
                <button
                  className="plain-icon tray-collapse"
                  aria-label="Collapse bottom panel"
                  title="Collapse bottom panel"
                  onClick={collapse}
                >
                  <ChevronDown size={16} />
                </button>
              </>
            );
            return (
              <div
                className="asset-tray"
                // F6 skips a folded tray, as it skips a folded inspector.
                data-panel-region={collapsed ? undefined : "assets"}
                tabIndex={-1}
              >
                {trayTab === "models" ? (
                  <ModelTray
                    pack={pack}
                    tabs={tabs}
                    actions={actions}
                    activeModelId={selectedModelId}
                    sceneName={scene.name}
                    filters={modelFilters}
                    onFilters={setModelFilters}
                    onOpen={(id) => {
                      setSelectedModelId(id);
                      showModel();
                    }}
                    onDragModel={(id, group) => {
                      setDraggingModelId(id);
                      if (id) {
                        draggedModels.current = group;
                        showView("playground");
                      }
                    }}
                    onAddToScene={(ids) => void withError(() => addManyToScene(ids))}
                    onSend={startRemark}
                    onChanged={reload}
                    onError={setError}
                    onFirstAction={(action) => {
                      if (action === "import") modelInput.current?.click();
                      else setTrayTab("references");
                    }}
                  />
                ) : trayTab === "references" ? (
                  <>
                    <div className="tray-toolbar">
                      {tabs}
                      <div className="tray-toolbar-end">{actions}</div>
                    </div>
                    <div className="tray-content tray-references">
                      <ReferenceSection
                        packId={pack.id}
                        references={pack.references}
                        onChanged={() => void reload()}
                      />
                      <DocumentSection
                        packId={pack.id}
                        documents={pack.documents ?? []}
                        onChanged={() => void reload()}
                      />
                    </div>
                  </>
                ) : (
                  <CaptureShelf
                    pack={pack}
                    sceneId={captureSceneFilter}
                    tabs={tabs}
                    actions={actions}
                    onCapture={() => void withError(capture)}
                    onChanged={reload}
                    onNotice={setToast}
                    onError={setError}
                  />
                )}
              </div>
            );
          }}
          right={
            <RemarksPanel
              packId={pack.id}
              field={remarkField}
              picks={picks}
              picked={picked.length}
              marks={annotation && annotation.marks.length}
              onClearPicks={() => {
                setSentModels(null);
                setLeftOut(selectionKey);
              }}
              onMark={() => void withError(annotate)}
              onDiscardMarks={() => setAnnotation(null)}
              onSend={sendRemark}
              onShow={showRemark}
              onOpenModel={openModel}
            />
          }
        />
      </div>
      <input
        hidden
        ref={modelInput}
        type="file"
        multiple
        accept=".glb,.gltf,.fbx,.vox"
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          if (event.target.files)
            void withError(() =>
              handleFiles(event.target.files!, mode === "model" && !!selectedModelId),
            );
          event.target.value = "";
        }}
      />
      {error && (
        <div className="global-error" role="alert">
          {error}
          <button aria-label="Dismiss error" onClick={() => setError(null)}>
            <X size={16} />
          </button>
        </div>
      )}
      <StoreImagesCard packId={pack.id} />
      {arrayOpen && selectionIds.length > 0 && (
        <ArrayDialog
          label={selectionLabel()}
          spacing={arrayOpen.spacing}
          onClose={() => setArrayOpen(null)}
          onApply={makeArray}
        />
      )}
      {shotOpen && (
        <ShotDialog
          shots={scene.shots ?? []}
          onClose={() => setShotOpen(false)}
          onSave={(request) => {
            setShotOpen(false);
            void withError(() => saveShot(request));
          }}
        />
      )}
      {addModelOpen && (
        <Modal label="Add model" onClose={() => setAddModelOpen(false)}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void withError(addModel);
            }}
          >
            <div className="modal-icon">
              <Box size={23} />
            </div>
            <h2>Add model</h2>
            <label htmlFor="model-name">Model name</label>
            <input
              id="model-name"
              autoFocus
              placeholder="e.g. Little market stall"
              value={newModelName}
              onChange={(event) => setNewModelName(event.target.value)}
            />
            <div className="modal-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setAddModelOpen(false)}
              >
                Cancel
              </button>
              <button className="primary-button" type="submit">
                Add model <ChevronRight size={16} />
              </button>
            </div>
          </form>
        </Modal>
      )}
      <StatusBar
        title={
          mode === "playground"
            ? scene.name
            : selectedModel
              ? `${selectedModel.name}${selectedModel.revisions.length ? ` v${selectedModel.revisions.findIndex((item) => item.id === selectedModel.selectedRevisionId) + 1}` : ""}`
              : "No model"
        }
        facts={
          mode === "playground"
            ? [`${scene.objects.length} ${scene.objects.length === 1 ? "object" : "objects"}`]
            : selectedModel
              ? [
                  `${selectedModel.revisions.length} ${selectedModel.revisions.length === 1 ? "version" : "versions"}`,
                ]
              : []
        }
        selection={
          mode !== "playground" || !selectedObjects.length
            ? null
            : selectedObject
              ? (pack.models.find((item) => item.id === selectedObject.modelId)?.name ?? null)
              : (selectedGroup?.name ?? `${selectedObjects.length} objects`)
        }
        saving={sceneEditor.status.busy}
        savedAt={pack.updatedAt}
      />
      {releaseOpen && (
        <ReleaseDialog
          pack={pack}
          onChanged={showPack}
          onOpenModel={(id) => {
            onCloseRelease();
            setSelectedModelId(id);
            showModel();
          }}
          onOpenCheck={onOpenCheck}
          onClose={onCloseRelease}
        />
      )}
    </>
  );
}
