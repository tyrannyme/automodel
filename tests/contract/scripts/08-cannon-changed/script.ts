// Changes a finished model: one part again, one new part, one clip more. The rest stays.
import cannon, { clips, parts, sockets } from "model";
import { ball, moving, rod } from "flesh";

console.log(
  clips.map((clip) => clip.name),
  sockets.map((socket) => socket.name),
  parts.length,
);
const { wheelL } = cannon;
const [x, y, z] = wheelL!.middle;
const bore = rod(0.4, 0.02, 20).lean(90).at(x, y, z).of(wheelL!.materials[0]!);
const charm = ball(0.03, 16)
  .at(x + 0.05, y, z)
  .color("#4fb6c4")
  .follow("wheelL");
export default moving(cannon, {
  parts: { wheelL: wheelL!.cut(bore), charm },
  clips: { nod: { loop: true, barrel: { 0: {}, 0.3: { turn: [8, 0, 0] }, 0.6: {} } }, idle: null },
});
