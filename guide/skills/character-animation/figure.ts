// A plain figure to try clips on: the bones of person(…) and one tube for each limb.
import { ball, blend, hand, join, moving, person, tube, type Point } from "flesh";
import { moves } from "moveset";

export const figure = (tall: number, heads: number, options: Parameters<typeof moves>[1] = {}) => {
  const b = person(tall, { heads });
  const thick = (tall / heads) * 0.24; // everything grows with the head
  const [hipX, hipY] = b.LeftUpperLeg.from;
  const face = b.Head.to[1] - b.Head.from[1];
  const leg = tube(
    [[hipX, hipY, 0], b.LeftLowerLeg.from, b.LeftFoot.from],
    [thick * 1.1, thick * 0.8, thick * 0.6],
    14,
    { smooth: 5 },
  );
  const seat = ball(thick * 1.6, 24)
    .scale(1.15, 0.8, 0.85)
    .up(hipY + thick * 0.3);
  const trousers = blend(thick * 0.3, seat, leg, leg.flip(), { triangles: 1500 })
    .color("#39506b")
    .cloth();
  const shoe = ball(thick, 16)
    .scale(0.8, 0.7, 1.6)
    .at(b.LeftFoot.from[0], thick * 0.5, thick * 0.5)
    .move(([x, y, z]): Point => [x, Math.max(0, y), z])
    .color("#3a2c26")
    .leather();
  const trunk = tube(
    [
      [0, hipY - thick * 0.5, 0],
      b.Spine.from,
      b.Chest.from,
      [0, b.Neck.from[1] - thick * 0.2, 0],
      b.Head.from,
    ],
    [
      [thick * 2.6, thick * 1.6],
      [thick * 2, thick * 1.45],
      [thick * 2, thick * 1.45],
      [thick * 1.5, thick],
      [thick * 0.6, thick * 0.6],
    ],
    24,
    { smooth: 5 },
  );
  const arms = tube(
    [
      [0, b.LeftUpperArm.from[1] - thick * 0.3, 0],
      b.LeftUpperArm.from,
      b.LeftLowerArm.from,
      b.LeftHand.from,
    ],
    [thick * 0.8, thick * 0.8, thick * 0.6, thick * 0.45],
    14,
    { smooth: 5 },
  ).mirror();
  const coat = blend(thick * 0.4, trunk, arms, { triangles: 2500 })
    .color("#b8543f")
    .cloth();
  const skull = ball(face * 0.5, 28)
    .scale(0.9, 1, 0.95)
    .up(b.Head.from[1] + face * 0.45);
  const nose = ball(face * 0.08, 12).at(0, b.Head.from[1] + face * 0.42, face * 0.46);
  const head = join(skull, nose).color("#e2ab85").skin().follow("Head");
  const hands = join(hand(b, "LeftHand"), hand(b, "RightHand")).color("#e2ab85").skin();
  return moving(
    {
      trousers,
      shoe_l: shoe.follow("LeftFoot"),
      shoe_r: shoe.flip().follow("RightFoot"),
      coat,
      head,
      hands,
    },
    { bones: b, clips: moves(b, { thick: thick * 1.75, ...options }) },
  );
};
