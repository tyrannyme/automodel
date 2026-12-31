/** A Poly Haven (polyhaven.com, CC0) asset a revision used: kept as its provenance. */
export interface PolyHavenUse {
  id: string;
  name: string;
  type: "textures" | "hdris" | "models";
  url: string;
  authors: string[];
  license: "CC0-1.0";
  resolution: string;
}

/** One line for the version panel: "Poly Haven (CC0): Wood Planks by Amal Kumar, …". */
export function polyHavenSummary(uses: readonly PolyHavenUse[]): string {
  return `Poly Haven (CC0): ${uses
    .map((use) => `${use.name}${use.authors.length ? ` by ${use.authors.join(", ")}` : ""}`)
    .join("; ")}`;
}
