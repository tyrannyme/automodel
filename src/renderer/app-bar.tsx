import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Box, ClipboardCheck, Minus, MoveUpRight, Settings, Square, X } from "@/icons.tsx";
import markIcon from "@/assets/mark.svg";
import type { PackSummary } from "@shared/pack.ts";
import type { BlenderStatus } from "./settings-dialog.tsx";
import { AppMenus, type AppMenuActions } from "./app-menus.tsx";
import { PackSwitcher, type PackSwitcherActions } from "./pack-switcher.tsx";
import { useCaptureAsset } from "./capture-preview.tsx";
import { UpdateButton } from "./update-button.tsx";
import "./app-bar.css";

const dragStyle = { WebkitAppRegion: "drag" } as CSSProperties;
const noDragStyle = { WebkitAppRegion: "no-drag" } as CSSProperties;

/** How many of the open pack's models sit in each status. */
type PackProgress = { ready: number; "in-progress": number; planned: number };

export function packProgress(pack: PackSummary): PackProgress {
  return {
    ready: pack.readyCount,
    "in-progress": pack.deliverableCount - pack.readyCount - pack.plannedCount,
    planned: pack.plannedCount,
  };
}

/**
 * The app bar: CatKit's menus, the open pack and how ready it is on the left;
 * Blender and the pack-wide actions on the right (DESIGN.md "Pack status sits in
 * the title bar"). It is also the window's drag region.
 */
export function AppBar({
  packs,
  activePack,
  blender,
  menus,
  switcher,
  onReadiness,
  onCheck,
  onReleases,
  onSettings,
  onBlender,
}: {
  packs: PackSummary[];
  activePack: PackSummary | undefined;
  blender: BlenderStatus;
  menus: AppMenuActions;
  switcher: PackSwitcherActions;
  /** Shows the ready models in the Assets panel. */
  onReadiness: (() => void) | undefined;
  onCheck: (() => void) | undefined;
  onReleases: (() => void) | undefined;
  onSettings(): void;
  onBlender(): void;
}) {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    let mounted = true;
    void window.catkit.windowState().then((state) => {
      if (mounted) setMaximized(state.maximized);
    });
    const unsubscribe = window.catkit.onWindowStateChanged((state) =>
      setMaximized(state.maximized),
    );
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  return (
    <header
      className="app-bar"
      style={dragStyle}
      data-panel-region="app-bar"
      tabIndex={-1}
      onDoubleClick={(event) => {
        if (event.target === event.currentTarget) window.catkit.windowAction("toggle-maximize");
      }}
    >
      <span className="app-bar-brand">
        <span
          className="app-bar-mark"
          aria-hidden="true"
          style={{ maskImage: `url("${markIcon}")` }}
        />
        CatKit
      </span>
      <div style={noDragStyle} className="app-bar-group">
        <AppMenus actions={menus} />
      </div>
      <div style={noDragStyle} className="app-bar-group">
        <PackSwitcher packs={packs} active={activePack} actions={switcher} />
      </div>
      {activePack && (
        <ReadinessMeter
          progress={packProgress(activePack)}
          onClick={onReadiness}
          style={noDragStyle}
        />
      )}
      <span className="app-bar-spacer" />
      <div style={noDragStyle} className="app-bar-group">
        <BlenderLight status={blender} onOpen={onBlender} />
      </div>
      <div style={noDragStyle} className="app-bar-group app-bar-actions">
        <UpdateButton />
        {onCheck && (
          <button type="button" className="app-bar-action" onClick={onCheck}>
            <ClipboardCheck size={16} />
            Check pack
          </button>
        )}
        {onReleases && (
          <button type="button" className="app-bar-action" onClick={onReleases}>
            <MoveUpRight size={16} />
            Releases
          </button>
        )}
        <AppBarIcon label="Settings (Ctrl ,)" onClick={onSettings}>
          <Settings size={16} />
        </AppBarIcon>
      </div>
      <div style={noDragStyle} className="app-bar-group app-bar-window">
        <AppBarIcon label="Minimize" onClick={() => window.catkit.windowAction("minimize")}>
          <Minus size={16} />
        </AppBarIcon>
        <AppBarIcon
          label={maximized ? "Restore" : "Maximize"}
          onClick={() => window.catkit.windowAction("toggle-maximize")}
        >
          <Square size={14} />
        </AppBarIcon>
        <AppBarIcon
          label="Close"
          className="app-bar-close"
          onClick={() => window.catkit.windowAction("close")}
        >
          <X size={16} />
        </AppBarIcon>
      </div>
    </header>
  );
}

function AppBarIcon({
  label,
  className,
  onClick,
  children,
}: {
  label: string;
  className?: string;
  onClick(): void;
  children: ReactNode;
}) {
  const name = label.replace(/ \(.*\)$/, "");
  return (
    <button
      type="button"
      className={`app-bar-icon${className ? ` ${className}` : ""}`}
      aria-label={name === "Minimize" || name === "Close" ? `${name} window` : name}
      title={label}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** The ready count as a segmented bar and a number, the fact the user checks most often. */
export function ReadinessMeter({
  progress,
  onClick,
  style,
}: {
  progress: PackProgress;
  onClick?: (() => void) | undefined;
  style?: CSSProperties;
}) {
  const total = progress.ready + progress["in-progress"] + progress.planned;
  if (!total) return null;
  const parts = [
    ["ready", progress.ready, "ready"],
    ["in-progress", progress["in-progress"], "in progress"],
    ["planned", progress.planned, "planned"],
  ] as const;
  const summary = parts
    .filter(([, count]) => count)
    .map(([, count, label]) => `${count} ${label}`)
    .join(", ");
  return (
    <button
      type="button"
      className="readiness-meter"
      style={style}
      onClick={onClick}
      disabled={!onClick}
      aria-label={`${progress.ready} of ${total} models ready: ${summary}. Show ready models.`}
      title={`${summary}\nShow the ready models in Assets`}
    >
      <ReadinessBar progress={progress} />
      <strong>{progress.ready}</strong>
      <span>of {total} ready</span>
    </button>
  );
}

export function ReadinessBar({ progress }: { progress: PackProgress }) {
  return (
    <span className="readiness-bar" aria-hidden="true">
      {(["ready", "in-progress", "planned"] as const).map(
        (status) =>
          progress[status] > 0 && (
            <span key={status} className={status} style={{ flexGrow: progress[status] }} />
          ),
      )}
    </span>
  );
}

/** A Spectrum status light: a dot and a word, so colour is never the only signal. */
function BlenderLight({ status, onOpen }: { status: BlenderStatus; onOpen(): void }) {
  // Not missed where new models are made without it.
  if (!status.found && status.engine === "flesh") return null;
  const label = status.found ? "Blender found" : "Blender not found";
  return (
    <button
      type="button"
      className="app-bar-blender status-light"
      data-status={status.found ? "ready" : "warn"}
      onClick={onOpen}
      title={label}
      aria-label={label}
    >
      Blender
    </button>
  );
}

/** A pack's cover: its chosen or latest capture, else a 3D placeholder. */
export function PackCover({
  packId,
  cover,
  className,
}: {
  packId: string;
  cover: string | null;
  className?: string;
}) {
  const image = useCaptureAsset(packId, cover ?? "");
  return (
    <span className={`pack-cover${className ? ` ${className}` : ""}`} aria-hidden="true">
      {cover && !image.error ? (
        <img src={image.url} alt="" decoding="async" draggable={false} onError={image.onError} />
      ) : (
        <Box size={16} />
      )}
    </span>
  );
}
