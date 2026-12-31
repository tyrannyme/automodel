// The smallest useful script: one part, with colours from the pack.
import { box, join } from "flesh";
import { palette } from "pack";

const slat = box(0.6, 0.12, 0.6).round(0.012).color(palette.Oak);
const slats = slat.row(4, [0, 0.14, 0]).stand();
const posts = box(0.05, 0.56, 0.05).corners(0.49, 0.49).up(0.29).color(palette["Oak shadow"]);
export default { Crate: join(slats, posts) };
