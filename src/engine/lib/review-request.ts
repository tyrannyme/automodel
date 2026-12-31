import type { Pack } from "../../shared/pack.ts";

/** A pack model or reference that a brief names. */
export type Mention = { kind: "model" | "reference"; id: string; name: string };

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The pack items a brief names: @-tags (`@{Lantern}`, `@{pack reference: Moodboard}`,
 * `@{model reference: Sketch}`) and other models' full names in plain text.
 */
export function requestMentions(text: string, pack: Pack, modelId: string): Mention[] {
  const found = new Map<string, Mention>();
  const add = (mention: Mention) => found.set(mention.id, mention);
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const others = pack.models.filter((model) => model.id !== modelId);
  for (const [, tag] of text.matchAll(/@\{([^}\n]{1,200})\}/g)) {
    const reference = /^(pack|model) reference:\s*(.+)$/i.exec(tag!);
    if (reference) {
      const pool =
        reference[1]!.toLowerCase() === "pack"
          ? pack.references
          : pack.models.flatMap((model) => model.references);
      const match = pool.find((item) => same(item.name, reference[2]!));
      if (match) add({ kind: "reference", id: match.id, name: match.name });
      continue;
    }
    const model = others.find((item) => same(item.name, tag!));
    if (model) add({ kind: "model", id: model.id, name: model.name });
  }
  // Short names such as "Cup" would match ordinary words.
  for (const model of others)
    if (
      model.name.trim().length >= 4 &&
      new RegExp(`(?<![\\p{L}\\p{N}])${escaped(model.name.trim())}(?![\\p{L}\\p{N}])`, "iu").test(
        text,
      )
    )
      add({ kind: "model", id: model.id, name: model.name });
  return [...found.values()].slice(0, 8);
}

const packReferenceTag = /@\{pack reference:\s*([^}\n]{1,200})\}/gi;

/**
 * The pack references a review uses: those the candidate's brief names
 * first, then the pack-wide ones. A pack reference another model's brief tags, such as
 * a creature's concept sheet, belongs to that model and stays out of unrelated reviews.
 */
export function reviewPackReferences(pack: Pack, mentions: readonly Mention[]): Pack["references"] {
  const tagged = new Set(
    pack.models.flatMap((model) =>
      [...model.brief.matchAll(packReferenceTag)].map(([, name]) => name!.trim().toLowerCase()),
    ),
  );
  const named = new Set(
    mentions.filter((item) => item.kind === "reference").map((item) => item.id),
  );
  return [
    ...pack.references.filter((reference) => named.has(reference.id)),
    ...pack.references.filter(
      (reference) => !named.has(reference.id) && !tagged.has(reference.name.trim().toLowerCase()),
    ),
  ];
}
