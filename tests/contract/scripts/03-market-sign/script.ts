// Letters from Flesh's own font, chance from a seed, and modules that import each other.
import { box, finish, join, random, rod, text } from "flesh";
import { palette } from "pack";
import { boards } from "./planks.ts";
import { nail, type Spot } from "metal";

const chance = random(11);
const board = boards({ wide: 0.9, high: 0.42, count: 3, color: palette.Oak!, chance });
const spots: Spot[] = [-1, 1].flatMap((x) =>
  [-1, 0, 1].map((y): Spot => [x * 0.39, y * 0.14, 0.022]),
);
const nails = join(...spots.map((spot) => nail(spot)));
const words = text("FRESH FISH", 0.09, 0.016).at(0, 0, 0.03).color("#f3e6c8");
const post = rod(1.5, 0.035).at(0, 0.77, -0.05).color(palette["Oak shadow"]).wood();
const foot = box(0.4, 0.06, 0.3).round(0.02).stand().color(palette["Oak shadow"]).wood();

console.log(
  "boards",
  board.size.map((x) => x.toFixed(3)),
  { nails: spots.length },
);
export default finish({ Board: join(board, nails, words).up(1.25), Post: join(post, foot) }, 0.3);
