/**
 * An empty composer folds when it loses focus, and what the conversation ends with, such as an
 * approval card, moves down by that much. A press on a button there leaves the focus where it is,
 * or the button would be gone from under the pointer before the click.
 */
export function keepComposerOpen(event: {
  target: EventTarget | null;
  preventDefault(): void;
}): void {
  const pressed = event.target as Element | null;
  if (pressed?.closest("button") && document.activeElement?.closest(".chat-composer"))
    event.preventDefault();
}
