import { box, join, type Shape } from "flesh";
import { shade } from "tones";

interface Boards {
  wide: number;
  high: number;
  count: number;
  color: string;
  chance: (low: number, high: number) => number;
}

/** Boards side by side, each a little different. */
export function boards({ wide, high, count, color, chance }: Boards): Shape {
  const each = high / count;
  return join(
    ...Array.from({ length: count }, (_, k) =>
      box(wide + chance(-0.02, 0.02), each - 0.008, 0.035)
        .round(0.008)
        .lean(chance(-0.8, 0.8))
        .up((k - (count - 1) / 2) * each)
        .color(shade(color, chance(0.88, 1.08))),
    ),
  ).wood();
}
