import { ball } from "flesh";

export type Spot = readonly [x: number, y: number, z: number];

export const nail = ([x, y, z]: Spot) =>
  ball(0.011, 10).scale(1, 1, 0.5).at(x, y, z).color("#4a4e57").metal(0.5);
