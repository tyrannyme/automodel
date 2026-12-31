// A picture from the pack decides the colours, one function call for each place that is painted.
import { finish, join, plate, ring, rod } from "flesh";
import { references } from "pack";

const crest = references["Crest"]!;
if (crest.width !== 16 || crest.height !== 16) throw new Error("The crest has another size.");

/** Every colour of the picture and how often it is there. */
const count = new Map<string, number>();
function* places(): Generator<[number, number]> {
  for (let row = 0; row < 16; row++)
    for (let column = 0; column < 16; column++) yield [(column + 0.5) / 16, (row + 0.5) / 16];
}
for (const [across, up] of places()) {
  const color = crest.at(across, up) ?? "clear";
  count.set(color, (count.get(color) ?? 0) + 1);
}
console.log(Object.fromEntries([...count].sort(([a], [b]) => a.localeCompare(b))));

const wide = 0.6;
const high = 0.8;
const cloth = plate(
  [
    [-wide / 2, 0],
    [0, -0.12],
    [wide / 2, 0],
    [wide / 2, high],
    [-wide / 2, high],
  ],
  0.012,
)
  .paint(([x, y, z]) => {
    const [across, up] = [x / 0.44 + 0.5, (y - 0.2) / 0.44];
    const own = across >= 0 && across <= 1 && up >= 0 && up <= 1 ? crest.at(across, up) : undefined;
    const weave = 1 + 0.04 * Math.sin(x * 420) * Math.sin(y * 420) + 0.02 * Math.sign(z);
    const [r, g, b] = (own ?? "#8c2f39")
      .match(/[0-9a-f]{2}/g)!
      .map((part) => parseInt(part, 16) * weave);
    return `#${[r!, g!, b!].map((v) => Math.min(255, Math.round(v)).toString(16).padStart(2, "0")).join("")}`;
  }, 1024)
  .cloth();
const bar = rod([-0.36, high, 0], [0.36, high, 0], 0.016).color("#6b4628").wood();
const rings = ring(0.028, 0.006)
  .turn("y", 90)
  .at(0.24, high + 0.01, 0)
  .mirror()
  .color("#d9a441")
  .metal();
export default finish({ Pennant: join(cloth, bar, rings) }, 0.15);
