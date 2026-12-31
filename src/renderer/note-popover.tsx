import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useOverlayRoot } from "./overlay-root.ts";
import { contextMenuPosition } from "./menu-navigation.ts";
import type { ContextMenuPoint } from "./context-menu.tsx";
import "./popover.css";

/**
 * A few words about something at a point, such as a mark just drawn. Enter or Save keeps
 * them and Shift+Enter adds a line; Escape, Skip or a click outside drops them.
 */
export function NotePopover({
  point,
  label,
  placeholder,
  maxLength,
  onSave,
  onCancel,
}: {
  point: ContextMenuPoint;
  label: string;
  placeholder: string;
  maxLength: number;
  onSave(comment: string): void;
  onCancel(): void;
}) {
  const root = useOverlayRoot();
  const panel = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [comment, setComment] = useState("");
  const [placement, setPlacement] = useState<{ left: number; top: number } | null>(null);
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;

  useLayoutEffect(() => {
    const element = panel.current;
    if (!element) return;
    setPlacement(
      contextMenuPosition(
        point,
        { width: element.offsetWidth, height: element.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
      ),
    );
  }, [point]);
  // Focus once placed: the panel is hidden while it is measured.
  useLayoutEffect(() => {
    if (placement) input.current?.focus();
  }, [placement]);

  useEffect(() => {
    const onPointer = (event: MouseEvent) => {
      if (!panel.current?.contains(event.target as Node)) cancelRef.current();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      cancelRef.current();
    };
    document.addEventListener("mousedown", onPointer, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onPointer, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, []);

  return createPortal(
    <form
      ref={panel}
      className="popover-panel note-popover"
      role="dialog"
      aria-label={label}
      style={placement ?? { left: point.x, top: point.y, visibility: "hidden" }}
      onSubmit={(event) => {
        // Portals bubble through React's tree, which may hold another form.
        event.preventDefault();
        event.stopPropagation();
        onSave(comment);
      }}
    >
      <textarea
        ref={input}
        aria-label="Comment"
        placeholder={placeholder}
        rows={3}
        maxLength={maxLength}
        value={comment}
        onChange={(event) => setComment(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          onSave(comment);
        }}
      />
      <div className="note-popover-actions">
        <button type="button" className="secondary-button" onClick={onCancel}>
          Skip
        </button>
        <button type="submit" className="primary-button">
          Save
        </button>
      </div>
    </form>,
    root,
  );
}
