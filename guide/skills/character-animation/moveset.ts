// The clips every two-legged figure of the pack shares, for the bones of person(…).
import { reach, timing, type Body, type Point, type Pose } from "flesh";

type Side = "Left" | "Right";
const [TAU, SIDES] = [2 * Math.PI, ["Left", "Right"] as const];

/** An arm from the T-pose: down to `out` degrees off the body, `swing` forward, the elbow bent. */
export const arm = (side: Side, swing = 0, elbow = 14, out = 13): Record<string, Pose> => {
  const s = side === "Left" ? 1 : -1;
  return {
    [`${side}UpperArm`]: {
      turn: [
        [0, 0, -s * (90 - out)],
        [-swing, 0, 0],
      ],
    },
    [`${side}LowerArm`]: { turn: [0, -s * elbow, 0] },
  };
};

/** Both feet stay where they were made, whatever the hips do. */
const planted = (bones: Body, poses: Record<string, Pose>) => ({
  ...poses,
  ...reach(bones, "LeftFoot", bones.LeftFoot.from as Point, { poses, turn: [0, 0, 0] }),
  ...reach(bones, "RightFoot", bones.RightFoot.from as Point, { poses, turn: [0, 0, 0] }),
});

/** `stride` is how far one step reaches, in leg lengths; `thick` is from the hips' joint to the
 * back of the body, and `nod` keeps the head off the ground when the body lies: 25 on a figure of three heads. */
export const moves = (
  bones: Body,
  { stride = 0.55, seconds = 1, swing = 26, thick = 0.13, nod = 18 } = {},
) => {
  const leg = bones.LeftUpperLeg.from[1] - bones.LeftFoot.from[1];
  const [stance, travel, toes] = [
    0.6,
    stride * leg,
    bones.LeftToes.from[2] - bones.LeftFoot.from[2],
  ];
  const drop = 1 - Math.sqrt(1 - (stride / 2) ** 2); // how far the hips come down for both legs to reach
  const foot = (side: Side, t: number, poses: Record<string, Pose>) => {
    const [x, y, z] = bones[`${side}Foot`].from;
    const air = Math.max(0, (t - stance) / (1 - stance)),
      ease = air * air * (3 - 2 * air);
    const ahead = air ? travel * (ease - 0.5) : travel * (0.5 - t / stance);
    // Heel first, flat, then up on the toes.
    const pitch = air
      ? 28 * (1 - ease) * (1 - air) - 14 * ease
      : 28 * Math.max(0, (t / stance - 0.7) / 0.3) ** 2 - 14 * Math.max(0, 1 - t / 0.08);
    const tip = Math.sin((Math.abs(pitch) * Math.PI) / 180) * toes * (pitch > 0 ? 1 : 0.4); // the sole rolls on toes or heel
    const lift = leg * 0.12 * Math.sin(Math.PI * air) + tip;
    return reach(bones, `${side}Foot`, [x, y + lift, z + ahead], { poses, turn: [pitch, 0, 0] });
  };
  const strike = timing([
    [0, 0],
    [0.32, -1],
    [0.44, 1.12],
    [0.56, 1],
    [1, 0],
  ]); // back, through, past, home
  const flinch = timing([
    [0, 0],
    [0.18, 1],
    [0.6, -0.15],
    [1, 0],
  ]);
  const sit = timing([
    [0, 0],
    [0.5, 1],
    [0.6, 0.97],
    [0.7, 1],
    [1, 1],
  ]); // the hips reach the ground
  const lie = timing([
    [0, 0],
    [0.12, 0.12],
    [0.42, 0.42],
    [0.72, 1.04],
    [0.82, 0.97],
    [0.9, 1],
    [1, 1],
  ]); // then the back
  return {
    idle: {
      loop: true,
      seconds: 3,
      pose: (t: number) => {
        const [breath, sway] = [Math.sin(2 * TAU * t), Math.sin(TAU * t)];
        return planted(bones, {
          Hips: { move: [leg * 0.025 * (1 + 0.3 * sway), -leg * 0.018, 0], turn: [0, 4, 3] },
          Spine: { turn: [0, 0, -2.5] },
          Chest: { turn: [-1.5 * breath, -3, -2] },
          Head: { turn: [breath, 9 * sway, 1] },
          ...arm("Left", 3 + 2 * sway, 18),
          ...arm("Right", -2 - 2 * sway, 12),
        });
      },
    },
    walk: {
      loop: true,
      seconds,
      speed: travel / (stance * seconds),
      pose: (t: number) => {
        const wave = Math.cos(TAU * t); // 1 where the left foot lands
        const Hips: Pose = {
          move: [
            leg * 0.03 * Math.sin(TAU * t),
            -leg * (drop + 0.012 + 0.014 * Math.cos(2 * TAU * (t - 0.08))),
            0,
          ],
          turn: [3, -6 * wave, 0],
        };
        return {
          Hips,
          Spine: { turn: [1, 5 * wave, 0] },
          Chest: { turn: [0, 6 * wave, 0] },
          Head: { turn: [-3, -5 * wave, 0] },
          ...arm("Left", -swing * Math.cos(TAU * (t - 0.04)), 20 - 8 * wave),
          ...arm("Right", swing * Math.cos(TAU * (t - 0.04)), 20 + 8 * wave),
          ...foot("Left", t, { Hips }),
          ...foot("Right", (t + 0.5) % 1, { Hips }),
        };
      },
    },
    punch: {
      seconds: 0.8,
      pose: (t: number) => {
        const [hit, late] = [strike(t), strike(t - 0.03)]; // the hips lead, the arm follows
        const reachOut = Math.max(0, late);
        return planted(bones, {
          Hips: {
            move: [0, -leg * 0.05 * Math.abs(hit), leg * 0.1 * hit],
            turn: [4 * hit, 22 * hit, 0],
          },
          Chest: { turn: [6 * hit, 20 * hit, 0] },
          Head: { turn: [-6 * hit, -34 * hit, 0] },
          ...arm("Left", 20 * Math.abs(hit), 14 + 60 * Math.abs(hit)),
          ...arm(
            "Right",
            88 * reachOut - 35 * Math.max(0, -late),
            14 + 85 * Math.max(0, -late),
            13,
          ),
        });
      },
    },
    hit: {
      seconds: 0.45,
      pose: (t: number) => {
        const [now, late] = [flinch(t), flinch(t - 0.08)];
        return planted(bones, {
          Hips: {
            move: [0, -leg * 0.04 * Math.abs(now), -leg * 0.09 * now],
            turn: [-6 * now, 0, 0],
          },
          Spine: { turn: [-9 * now, 6 * now, 0] },
          Chest: { turn: [-10 * now, 6 * now, 0] },
          Head: { turn: [16 * late, 0, 6 * late] },
          ...arm("Left", 30 * late, 14 + 30 * Math.abs(late), 13 + 20 * Math.abs(late)),
          ...arm("Right", 22 * late, 14 + 24 * Math.abs(late), 13 + 16 * Math.abs(late)),
        });
      },
    },
    die: {
      seconds: 1.4,
      pose: (t: number) => {
        const [down, flat, late] = [sit(t), lie(t), lie(t - 0.07)],
          hips = bones.Hips.from[1];
        const poses: Record<string, Pose> = {
          Hips: { move: [0, (thick - hips) * down, -leg * 0.93 * down], turn: [-90 * flat, 0, 0] },
          Spine: { turn: [24 * Math.sin(Math.PI * Math.min(1, flat)), 0, 0] },
          Head: { turn: [60 * (flat - late) + nod * flat, 16 * late, 0] },
          ...arm("Left", 50 * Math.sin(Math.PI * Math.min(1, late)), 16, 13 + 40 * late),
          ...arm("Right", 34 * Math.sin(Math.PI * Math.min(1, late)), 24, 13 + 26 * late),
        };
        const feet = SIDES.map((side, k) => {
          const [x, y, z] = bones[`${side}Foot`].from;
          return reach(bones, `${side}Foot`, [x, y + toes * 0.3 * flat, z], {
            poses,
            turn: [-70 * Math.max(0, flat), (k ? -20 : 12) * flat, 0],
          });
        });
        return { ...poses, ...feet[0], ...feet[1] };
      },
    },
  } as const;
};
