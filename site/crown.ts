import model from "model";
import { loft, material, moving, type Point } from "flesh";

// One strip of paper, folded into a zigzag and bent into a ring.
const paper = material("Paper", "#f6f6f6", { rough: 0.8 });
const fold = (k: number): Point[] => {
  const turn = (k / 14) * 2 * Math.PI;
  const [top, lean] = k % 2 ? [0.05, 1.04] : [0.098, 1.1];
  const at = (out: number, y: number): Point => [Math.cos(turn) * out, y, Math.sin(turn) * out];
  return [at(0.088, 0), at(0.088 * lean, top), at(0.0845 * lean, top), at(0.0845, 0)];
};
const strip = loft(Array.from({ length: 14 }, (_, k) => fold(k)), { closed: true });
const crown = strip.of(paper).flat().tilt(4).lean(-5).spin(8).at(-0.047, 0.318, 0.1);

export default moving(model, { parts: { crown } });
