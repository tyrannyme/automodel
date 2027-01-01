/** What must hold in a pack of format 2 beyond its schema: docs/format-2/pack.md, "A valid pack". */
export type Item = Record<string, unknown>;
type Any = Record<string, never>;
const list = (value: unknown) => value as (Any & { id: string; name: string })[];

/** Says what is wrong, in the order it is found. `pack` fits the schema. */
export function checkPack(pack: Item): string[] {
  const problems: string[] = [];
  const say = (ok: unknown, problem: string) => ok || problems.push(problem);
  const unique = (items: readonly unknown[], where: string) =>
    say(new Set(items).size === items.length, `${where} has the same one twice.`);
  const ids = (name: string, items: { id: string }[] = list(pack[name]), where = name) => {
    unique(
      items.map(({ id }) => id),
      where,
    );
    return new Set(items.map(({ id }) => id));
  };

  const models = ids("models");
  const scenes = ids("scenes");
  const skies = ids("skies");
  const captures = ids("captures");
  for (const name of ["palettes", "notes", "references", "documents", "films"]) ids(name);
  for (const name of ["modules", "effectSets"])
    unique(
      list(pack[name]).map((item) => item.name),
      name,
    );
  unique(
    list(pack.releases).map((item) => item.version),
    "releases",
  );
  const effects = new Set(
    list(pack.effectSets).flatMap((set) => {
      const names = set.effects as unknown as string[];
      unique(names, set.name);
      for (const review of list(set.reviews))
        say(
          (review.verdict === "ready") === !(review.defects as unknown as string[]).length,
          `The review of ${set.name}: defects go with revise.`,
        );
      return names.map((name) => `${set.name} ${name}`);
    }),
  );
  for (const palette of list(pack.palettes))
    unique(
      list(palette.colors).map(({ name }) => name.toLowerCase()),
      palette.name,
    );
  for (const { model, name } of list(pack.references))
    say(!model || models.has(model), `The reference ${name} is for a model that isn't there.`);

  for (const model of list(pack.models)) {
    const versions = ids("", list(model.versions), `${model.name}'s versions`);
    say(
      versions.size ? versions.has(model.current) : !model.current,
      `${model.name}'s current version isn't one of its versions.`,
    );
    const earlier = new Set<string>();
    for (const { id, parent } of list(model.versions)) {
      say(!parent || earlier.has(parent), `${model.name}: the parent of ${id} isn't before it.`);
      earlier.add(id);
    }
    for (const { version } of list(model.reviews))
      say(versions.has(version), `A review of ${model.name} names a version that isn't there.`);
  }

  const shots = new Map<string, Set<string>>();
  for (const scene of list(pack.scenes)) {
    const at = `${scene.name}: `;
    const objects = ids("", list(scene.objects), `${at}objects`);
    const groups = ids("", list(scene.groups), `${at}groups`);
    for (const name of ["lights", "particles", "effects"] as const)
      ids("", list(scene[name]), at + name);
    shots.set(scene.id, ids("", list(scene.shots), `${at}shots`));
    const holds = new Map<string, string>();
    for (const { id, model, group, attached, part, pose } of list(scene.objects)) {
      say(models.has(model), `${at}object ${id} has a model that isn't there.`);
      say(!group || groups.has(group), `${at}object ${id} has a group that isn't there.`);
      say(!part || !pose, `${at}object ${id} has a part and a pose.`);
      if (!attached) continue;
      const { to } = attached as { to: string };
      say(objects.has(to), `${at}object ${id} is attached to one that isn't there.`);
      holds.set(id, to);
    }
    for (const id of holds.keys()) {
      let next = holds.get(id);
      for (let steps = 0; next && next !== id && steps < holds.size; steps += 1)
        next = holds.get(next);
      say(next !== id, `${at}object ${id} is attached to itself, by way of others.`);
    }
    for (const { set, effect, attached } of list(scene.effects)) {
      say(effects.has(`${set} ${effect}`), `${at}there is no effect ${set} ${effect}.`);
      const to = (attached as { to: string } | undefined)?.to;
      say(!to || objects.has(to), `${at}an effect is attached to an object that isn't there.`);
    }
    const { sky } = scene.look as { sky?: { id: string } };
    say(!sky || skies.has(sky.id), `${at}its sky isn't one of the pack's.`);
    const shadows = list(scene.lights).filter((light) => light.enabled && light.castShadow);
    const maps = shadows.reduce((sum, { type }) => sum + (type === "point" ? 6 : 1), 0);
    say(shadows.length <= 4 && maps <= 12, `${at}too many lights cast shadows.`);
    const particles = list(scene.particles).reduce((sum, { count }) => sum + Number(count), 0);
    say(particles <= 4000, `${at}over 4000 particles.`);
    for (const { name, film, width, height } of list(scene.shots)) {
      if (!film) continue;
      const { seconds, orbit, cameraKeys, objects: moving } = film as unknown as Any;
      say(Number(width) <= 1920 && Number(height) <= 1080, `${at}the film ${name} is too large.`);
      say(!orbit || !cameraKeys, `${at}the film ${name} has an orbit and camera keys.`);
      let last = -1;
      for (const key of (cameraKeys ?? []) as unknown as { at: number }[]) {
        say(key.at > last && key.at <= seconds, `${at}the film ${name} has a key out of order.`);
        last = key.at;
      }
      for (const { closed, path } of (moving ?? []) as unknown as Any[])
        say(
          !closed || (path as unknown[]).length > 2,
          `${at}a closed path of ${name} is too short.`,
        );
    }
  }
  say(!pack.cover || captures.has(pack.cover as string), "The cover isn't one of the captures.");
  const references = new Set(list(pack.references).map(({ id }) => id));
  say(
    !pack.leadReference || references.has(pack.leadReference as string),
    "The leading reference isn't one of the pack's.",
  );
  for (const id of (pack.leadModels ?? []) as string[])
    say(models.has(id), "A leading model isn't there.");
  const { scene } = (pack.release ?? {}) as { scene?: string };
  say(!scene || scenes.has(scene), "The scene for releases isn't there.");
  const world = pack.world as { scene: string; shot: string } | undefined;
  say(!world || shots.get(world.scene)?.has(world.shot), "The world's scene or shot isn't there.");
  return problems;
}
