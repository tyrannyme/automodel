import { useCallback, useEffect, useState } from "react";
import { Info, Palette, Cuboid, Type, UserRound, X } from "@/icons.tsx";
import type { UserProfile } from "@shared/user-profile.ts";
import blenderGlyph from "@/assets/blender-glyph.svg";
import { errorMessage } from "./error-message.ts";
import { Modal } from "./modal.tsx";
import { ShortcutList } from "./shortcut-list.tsx";
import type { Theme } from "./theme.ts";
import "./settings-dialog.css";

export type BlenderStatus = Awaited<ReturnType<typeof window.catkit.blenderStatus>>;
export type SettingsSection = "appearance" | "blender" | "shortcuts" | "profile" | "about";

export const blenderDownload = "https://www.blender.org/download/";

/** Whether Blender is there, for the settings and the title bar; it may be installed at any time. */
export function useBlenderStatus(): BlenderStatus {
  const [status, setStatus] = useState<BlenderStatus>({ found: true, engine: "blender" });
  const refresh = useCallback(async () => {
    try {
      const next = await window.catkit.blenderStatus();
      // An unchanged status keeps its object, so the poll doesn't re-render the whole app.
      setStatus((current) =>
        current.found === next.found && current.engine === next.engine ? current : next,
      );
    } catch {
      // Keep the last known status.
    }
  }, []);
  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => void refresh(), 5000);
    return () => window.clearInterval(interval);
  }, [refresh]);
  return status;
}

const sections: Array<{ id: SettingsSection; label: string; icon: typeof Cuboid }> = [
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "blender", label: "Blender", icon: Cuboid },
  { id: "shortcuts", label: "Shortcuts", icon: Type },
  { id: "profile", label: "Profile", icon: UserRound },
  { id: "about", label: "About", icon: Info },
];

/** Work CatKit builds on or fetches for the user. Poly Haven asks apps that surface its assets to say so. */
const credits: Array<{ name: string; url: string; note: string }> = [
  {
    name: "Poly Haven",
    url: "https://polyhaven.com",
    note: "CC0 textures and HDRIs your agent can search and download.",
  },
  {
    name: "Blender",
    url: "https://www.blender.org",
    note: "Builds, bakes and exports every model.",
  },
  { name: "three.js", url: "https://threejs.org", note: "Draws the viewport." },
];

export function SettingsDialog({
  section: initialSection,
  blender,
  theme,
  onTheme,
  onClose,
}: {
  section: SettingsSection;
  blender: BlenderStatus;
  theme: Theme;
  onTheme(theme: Theme): void;
  onClose(): void;
}) {
  const [section, setSection] = useState(initialSection);
  return (
    <Modal label="Settings" className="settings-modal" onClose={onClose}>
      <nav className="settings-nav" aria-label="Settings sections">
        <h2>Settings</h2>
        {sections.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={section === id ? "page" : undefined}
            onClick={() => setSection(id)}
          >
            <Icon size={15} aria-hidden="true" />
            {label}
          </button>
        ))}
      </nav>
      <div className="settings-page">
        <button
          type="button"
          className="release-close"
          aria-label="Close settings"
          title="Close"
          onClick={onClose}
        >
          <X size={18} />
        </button>
        {section === "blender" ? (
          <BlenderSettings status={blender} />
        ) : section === "appearance" ? (
          <section aria-labelledby="settings-appearance-title">
            <h3 id="settings-appearance-title">Appearance</h3>
            <p className="settings-intro">
              The theme applies to all your packs. It doesn’t affect your renders.
            </p>
            <div className="settings-themes" role="radiogroup" aria-label="Theme">
              {(["dark", "light"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={theme === value}
                  className={`settings-theme theme-${value}`}
                  onClick={() => onTheme(value)}
                >
                  <span className="settings-theme-preview" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                  {value === "dark" ? "Dark" : "Light"}
                </button>
              ))}
            </div>
          </section>
        ) : section === "about" ? (
          <section aria-labelledby="settings-about-title">
            <h3 id="settings-about-title">About</h3>
            <p className="settings-intro">
              CatKit is a local studio where you and your agents make 3D asset packs.
            </p>
            <h4 className="settings-credits-title">Credits</h4>
            <ul className="settings-credits">
              {credits.map(({ name, url, note }) => (
                <li key={name}>
                  <a href={url} target="_blank" rel="noreferrer">
                    {name}
                  </a>
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : section === "shortcuts" ? (
          <section aria-labelledby="settings-shortcuts-title">
            <h3 id="settings-shortcuts-title">Shortcuts</h3>
            <p className="settings-intro">
              Viewport keys work while the viewport has focus; the rest work anywhere except while
              typing.
            </p>
            <ShortcutList />
          </section>
        ) : (
          <ProfileSettings onSaved={onClose} />
        )}
      </div>
    </Modal>
  );
}

function BlenderSettings({ status: { found, engine } }: { status: BlenderStatus }) {
  const [openError, setOpenError] = useState<string | null>(null);
  return (
    <section aria-labelledby="settings-blender-title">
      <h3 id="settings-blender-title">
        <img className="settings-blender-logo" src={blenderGlyph} alt="" draggable={false} />
        Blender
        <span className="status-light" data-status={found ? "ready" : "idle"}>
          {found ? "Found" : "Not found"}
        </span>
      </h3>
      <p className="settings-intro">
        {engine === "flesh"
          ? "New models are made with Flesh. Blender changes the models made with it and finished files, and imports FBX files."
          : "Builds, inspects and renders models."}{" "}
        CatKit starts its own, without a window, when there is work. Open Blender to look at or edit
        models yourself.
      </p>
      <div className="settings-actions">
        {found ? (
          <button
            type="button"
            className="small-button"
            onClick={() => {
              setOpenError(null);
              window.catkit.openBlender().catch((cause) => setOpenError(errorMessage(cause)));
            }}
          >
            Open Blender
          </button>
        ) : (
          <a className="small-button" href={blenderDownload} target="_blank" rel="noreferrer">
            Get Blender
          </a>
        )}
      </div>
      {openError && (
        <p className="modal-error" role="alert">
          {openError}
        </p>
      )}
    </section>
  );
}

const profileFields: Array<{
  field: keyof UserProfile;
  label: string;
  placeholder: string;
  multiline?: boolean;
}> = [
  { field: "name", label: "Name", placeholder: "How you’re credited as author" },
  { field: "website", label: "Website", placeholder: "https://…" },
  { field: "license", label: "Default license", placeholder: "e.g. CC0" },
  {
    field: "about",
    label: "About",
    placeholder: "Studio, attribution wishes, anything your agent should know…",
    multiline: true,
  },
];

/** Edits the app-wide profile agents use to credit the user's assets. Saving closes Settings. */
function ProfileSettings({ onSaved }: { onSaved(): void }) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void window.catkit
      .getProfile()
      .then(setProfile)
      .catch((cause) => setError(errorMessage(cause)));
  }, []);

  async function save(): Promise<void> {
    if (!profile) return;
    setSaving(true);
    setError(null);
    try {
      await window.catkit.saveProfile(profile);
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause));
      setSaving(false);
    }
  }

  return (
    <form
      aria-labelledby="settings-profile-title"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <h3 id="settings-profile-title">Profile</h3>
      <p className="settings-intro">Your agent uses these details to credit the assets you make.</p>
      <div className="profile-fields">
        {profileFields.map(({ field, label, placeholder, multiline }) => {
          const props = {
            id: `profile-${field}`,
            value: profile?.[field] ?? "",
            placeholder,
            disabled: !profile || saving,
            onChange: (event: { currentTarget: { value: string } }) => {
              const value = event.currentTarget.value;
              setProfile((current) => ({ ...current, [field]: value }));
            },
          };
          return (
            <div key={field}>
              <label htmlFor={props.id}>{label}</label>
              {multiline ? <textarea rows={4} {...props} /> : <input type="text" {...props} />}
            </div>
          );
        })}
      </div>
      {error && (
        <p className="modal-error" role="alert">
          {error}
        </p>
      )}
      <div className="modal-actions">
        <button className="primary-button" type="submit" disabled={!profile || saving}>
          Save profile
        </button>
      </div>
    </form>
  );
}
