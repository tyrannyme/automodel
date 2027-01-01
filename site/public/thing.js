// Pip, and how the cat stands in the room.
import { about, mul, turn, RIGHT } from "./hold.js";

const Y = [0, 1, 0];
const linear = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
export const FLOOR = -0.59;
export const LIGHT = { tint: linear("#ffb52e"), strength: 0.72 };
export const PLATE = "#ffd91a";
export const NEAR = 0.42; // how far Pip comes forward when turned over, so the writing is easy to read
export const MARK = [-0.135, 0.035, 0.56, -0.42]; // where the writing is pressed in: middle and half size, seen from below
const BOX = [0.98, 0.664, 0.72];
const pose = {
  front: mul(about(RIGHT, 0.02), about(Y, -0.5)),
  back: mul(mul(about(Y, -0.2), about(RIGHT, -0.1)), about(RIGHT, -1.2)),
  face: [0, -1, 0],
  half: [1, 0.72, 0.74],
  hover: 0.35,
  at: (q) => [
    0,
    FLOOR +
      [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ].reduce((a, v, i) => a + Math.abs(turn(q, v)[1]) * BOX[i], 0),
    0,
  ],
};
export const look = () => pose;
export const lower = { ...pose, hover: 0 };
