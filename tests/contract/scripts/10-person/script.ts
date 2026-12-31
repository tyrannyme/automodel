// From Flesh's guide. A grown person from the packed body data, dressed: the heaviest of these.
import { finish, human, join, moving, tube } from "flesh";
const who = human({
  tall: 1.74,
  sex: "woman",
  age: 26,
  from: { europe: 1 },
  face: { cheekbones: 0.4, jawOut: -0.2 },
  mood: { browsDown: 0.3 },
  morphs: ["blink"],
  hands: { left: { hold: 0.016 } },
});
const skin = who
  .bare("Head", "Neck", "LeftHand", "RightHand")
  .color("#d9a588")
  .paint((p) => (who.lips(p) ? "#b5605a" : undefined), 1024)
  .skin();
const brows = join(
  ...[who.lines.brow.left, who.lines.brow.right].map((l) =>
    tube(
      l,
      [
        [0.001, 0.0024],
        [0.0012, 0.0032],
        [0.0006, 0.0008],
      ],
      8,
      { smooth: 3 },
    ),
  ),
)
  .color("#3b2417")
  .follow("Head");
const jumper = who
  .wear(([x, y]) => y > 1 && Math.abs(x) < 0.66, { loose: 0.006 })
  .color("#1a1b1e")
  .cloth();
const jacket = who
  .wear(
    ([x, y, z]) => y > 1.08 && y < 1.47 && Math.abs(x) < 0.6 && !(z > 0 && Math.abs(x) < 0.04),
    { loose: 0.018, thick: 0.006, even: 14 },
  )
  .color("#39404d")
  .leather();
const trousers = who
  .wear(([x, y]) => y > 0.2 && y < 1.08 && Math.abs(x) < 0.3, {
    loose: ([, y]) => 0.012 + 0.016 * Math.max(0, 1 - y),
    even: 10,
  })
  .color("#6b6a58")
  .cloth();
const boots = who
  .wear(([, y]) => y < 0.27, {
    loose: ([, y]) => (y > 0.12 ? 0.014 : 0.006),
    thick: 0.005,
    even: 6,
  })
  .move(([x, y, z]) => [x, Math.max(y, 0), z])
  .color("#2a2421")
  .leather();
export default moving(
  finish(
    {
      skin,
      brows,
      jumper,
      jacket,
      trousers,
      boots,
      eyes: who.eyes({ iris: "#6b4423" }),
      lashes: who.lashes.color("#241812"),
    },
    0.1,
  ),
  {
    bones: who.bones,
    clips: {
      idle: {
        loop: true,
        seconds: 3,
        pose: (t) => ({
          LeftUpperArm: { turn: [0, 0, -72] },
          RightUpperArm: { turn: [0, 0, 74] },
          Chest: { turn: [1.5 * Math.sin(2 * Math.PI * t), 0, 0] },
        }),
      },
    },
  },
);
