/**
 * The open pack's viewport shows the person what an agent does there. Other packs, and
 * shots, which change nothing, render offscreen.
 */
export const playgroundRoute = (
  request: { packId?: string; command?: { type: string } },
  openPackId: string | null,
): "studio" | "offscreen" =>
  request.packId !== undefined && request.packId === openPackId && request.command?.type !== "shot"
    ? "studio"
    : "offscreen";
