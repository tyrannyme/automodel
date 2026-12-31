// A fox with one skin and bones of its own, and a four-beat walk that any four-legged animal can take over.
import {
  ball,
  blend,
  join,
  moving,
  reach,
  tube,
  type Bone,
  type Point,
  type Pose,
  type Shape,
} from "flesh";
const both = (s: Shape) => join(s, s.flip());
const legs = {
  LeftHind: [0.1, -0.26, 0],
  LeftFore: [0.1, 0.24, 0.25],
  RightHind: [-0.1, -0.26, 0.5],
  RightFore: [-0.1, 0.24, 0.75],
} as const; // x, z and when it lands: hind, then fore of one side
const leg = (z: number, back: number) =>
  tube(
    [
      [0.06, 0.5, z],
      [0.1, 0.3, z + back],
      [0.1, 0.13, z - back],
      [0.1, 0.04, z],
    ],
    [0.1, 0.062, 0.04, 0.042],
    20,
    { smooth: 4 },
  );
const paw = (z: number) =>
  ball(0.05, 16)
    .scale(0.9, 0.7, 1.3)
    .at(0.1, 0.034, z + 0.025);
const trunk = tube(
  [
    [0, 0.5, -0.36],
    [0, 0.52, -0.2],
    [0, 0.5, 0.05],
    [0, 0.53, 0.28],
  ],
  [0.1, 0.135, 0.14, 0.13],
  32,
  { smooth: 5 },
);
const neck = tube(
  [
    [0, 0.5, 0.22],
    [0, 0.64, 0.33],
    [0, 0.78, 0.42],
  ],
  [0.14, 0.11, 0.1],
  28,
  { smooth: 4 },
);
const head = ball(0.145, 32).scale(1.05, 0.9, 1).at(0, 0.83, 0.46),
  muzzle = ball(0.07, 20).scale(0.9, 0.7, 1.6).at(0, 0.79, 0.6),
  ear = tube(
    [
      [0.07, 0.9, 0.44],
      [0.095, 1.06, 0.42],
    ],
    [
      [0.05, 0.025],
      [0.006, 0.004],
    ],
    16,
  );
const tail = tube(
  [
    [0, 0.53, -0.32],
    [0, 0.56, -0.5],
    [0, 0.46, -0.68],
    [0, 0.4, -0.84],
  ],
  [0.05, 0.085, 0.1, 0.012],
  24,
  { smooth: 5 },
);
const bones: Record<string, Bone> = {
  Spine: { from: [0, 0.52, -0.3], to: [0, 0.52, 0.0] },
  Chest: { on: "Spine", from: [0, 0.52, 0], to: [0, 0.52, 0.26] },
  Neck: { on: "Chest", from: [0, 0.54, 0.26], to: [0, 0.76, 0.42] },
  Head: { on: "Neck", from: [0, 0.78, 0.42], to: [0, 0.8, 0.62] },
  Tail: { on: "Spine", from: [0, 0.53, -0.34], to: [0, 0.52, -0.58] },
  Tail2: { on: "Tail", to: [0, 0.4, -0.84] },
};
for (const [name, [x, z]] of Object.entries(legs)) {
  const bend = name.endsWith("Hind") ? 0.035 : -0.02;
  bones[name] = {
    on: name.endsWith("Fore") ? "Chest" : "Spine",
    from: [x, 0.48, z],
    to: [x, 0.27, z + bend],
  };
  bones[`${name}Shin`] = { on: name, to: [x, 0.07, z] };
  bones[`${name}Paw`] = { on: `${name}Shin`, from: [x, 0.07, z], to: [x, 0.03, z + 0.07] };
}
const fox = blend(
  0.05,
  trunk,
  neck,
  head,
  [muzzle, 0.03],
  [both(ear), 0.02],
  tail,
  both(leg(0.24, -0.02)),
  both(leg(-0.26, 0.035)),
  [both(paw(0.24)), 0.02],
  [both(paw(-0.26)), 0.02],
  { triangles: 7000 },
)
  .paint(([, y, z]) => (y < 0.2 ? "#4a2c22" : z < -0.74 ? "#fff1dc" : "#d9692b"))
  .skin()
  .follow(Object.keys(bones));
const [TAU, STRIDE, STANCE] = [2 * Math.PI, 0.3, 0.65];
const walk = {
  loop: true,
  seconds: 1,
  speed: STRIDE / STANCE,
  pose: (t: number) => {
    const sway = Math.sin(TAU * t);
    const poses: Record<string, Pose> = {
      Spine: {
        move: [0.008 * sway, -0.045 + 0.007 * Math.cos(2 * TAU * t), 0],
        turn: [0, 4 * sway, 2 * sway],
      },
      Chest: { turn: [0, -7 * sway, -3 * sway] },
      Neck: { turn: [3 * Math.cos(2 * TAU * (t - 0.1)), 3 * sway, 0] },
      Tail: { turn: [4, 12 * Math.sin(TAU * (t - 0.12)), 0] },
      Tail2: { turn: [0, 16 * Math.sin(TAU * (t - 0.24)), 0] },
    };
    return Object.entries(legs).reduce((all, [name, [x, z, lands]]) => {
      const p = (t - lands + 1) % 1,
        air = Math.max(0, (p - STANCE) / (1 - STANCE)),
        ease = air * air * (3 - 2 * air);
      const place: Point = [
        x,
        0.07 + 0.07 * Math.sin(Math.PI * air),
        z + STRIDE * (air ? ease - 0.5 : 0.5 - p / STANCE),
      ];
      return {
        ...all,
        ...reach(bones, `${name}Paw`, place, { poses, turn: [40 * Math.sin(Math.PI * air), 0, 0] }),
      };
    }, poses);
  },
};
export default moving({ fox }, { bones, clips: { walk } });
