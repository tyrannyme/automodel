// Every command, field and part of the window has a number of its own (`const NAME: u32 = 123`). Two with the same number do
// each other's work, or nothing. Menus (`M_…`) are counted apart, and `SW_…` are places in a list.
import { readFileSync, readdirSync } from "node:fs";

const folder = "automodel/window";
// Those that take the numbers after them too, and how many in all.
const many = {
  CONNECT_TO: 1, // the two after it have names of their own
  EXACT: 7, // where it is, how it is turned and its size
  FINISH: 3, // three looks
  LINED: 9, // X, Y and Z, at the least, the middle and the most
  PIC: 3, // what the kit's wall takes for the size of its pictures
  RENEWAL: 4, // and its newer version
  PROJ: 21, // and its list of projects
  SLOT: 64, // the colours of an object
  KNOBS: 500,
  SWATCH_AT: 1000,
  PHOTO_AT: 7000,
};
const counts = new Set(["SLOTS"]);

const wrong = [];
const all = new Map();
const sources = readdirSync(folder)
  .filter((name) => name.endsWith(".blood") && !name.endsWith("_tests.blood"))
  .map((name) => [name, readFileSync(`${folder}/${name}`, "utf8")]);
for (const [name, text] of sources) {
  for (const [, id, at] of text.matchAll(/\bconst ([A-Z][A-Z0-9_]*): u32 = (\d+)/g)) {
    if (id.startsWith("SW_") || counts.has(id)) continue;
    all.set(id, { at: Number(at), name });
  }
}
// Whoever counts on from a number has to say how far.
for (const [name, text] of sources) {
  for (const [, id] of text.matchAll(/\b([A-Z][A-Z0-9_]*)\s*\+\s*[a-z0-9]/g)) {
    if (all.has(id) && !(id in many))
      wrong.push(`${name} counts on from ${id}: say in this check how many it takes`);
  }
}
for (const id of Object.keys(many))
  if (!all.has(id)) wrong.push(`${id} is gone: take it out of this check`);
for (const kind of ["commands", "menus"]) {
  const taken = new Map();
  for (const [id, { at, name }] of all) {
    if (id.startsWith("M_") !== (kind === "menus")) continue;
    if (kind === "commands" && at < 10)
      wrong.push(`${id} is ${at}: the kit keeps 1 to 9 for itself`);
    for (let n = at; n < at + (many[id] ?? 1); n++) {
      const other = taken.get(n);
      if (other) {
        wrong.push(`${n} is both ${other} and ${id} (${name})`);
        break;
      }
      taken.set(n, id);
    }
  }
}
if (wrong.length) {
  console.error([...new Set(wrong)].join("\n"));
  process.exit(1);
}
console.log(`${all.size} numbers in the window, none given twice.`);
