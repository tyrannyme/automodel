import assert from "node:assert/strict";
import { test } from "node:test";
import { testEngine } from "../../tests/fake-worker.ts";
import { encodePng } from "../../agent/lib/image-limits.ts";
import { addRemark, answerRemark, deleteRemark, packRemarks } from "../main/remarks.ts";
import { addModels, createPack, getPack } from "../main/store.ts";

const picture = encodePng(new Uint8Array(16 * 16 * 4).fill(120), { width: 16, height: 16 });

function market(t: Parameters<typeof testEngine>[0]) {
  const engine = testEngine(t);
  const pack = createPack("Market");
  const [barrel] = addModels(pack.id, [{ name: "Barrel", brief: "A barrel" }]);
  return { ...engine, packId: pack.id, barrel: barrel!, scene: getPack(pack.id).scenes[0]! };
}

test("a remark reaches the agent with its marks and picture, and the answer comes back", async (t) => {
  const { ok, call, packId, barrel, scene } = market(t);
  const { id } = addRemark(
    packId,
    {
      text: "Make this rounder",
      view: { kind: "scene", sceneId: scene.id, scene: scene.name },
      marks: [
        {
          mark: 1,
          kind: "circle",
          color: "#f00",
          at: [40, 60],
          pointsAt: [{ name: "Barrel", parts: ["Lid"] }],
        },
      ],
      picks: [{ modelId: barrel.id, model: "Barrel" }],
    },
    picture,
  );
  // It is mentioned with whatever else the agent asks for, until one answers.
  const { remarks } = await ok("list_models", { packId: "Market" });
  assert.match(remarks, /a remark on this pack: list_remarks/);
  const listed = await ok("list_remarks", { packId: "Market" });
  assert.equal(listed.total, 1);
  assert.equal(listed.remarks[0].about, scene.name);
  assert.equal((await ok("wait_for_remark", { waitSeconds: 0 })).remarks.length, 1);

  const reply = await call("read_remark", { packId: "Market", remarkId: id.slice(0, 6) });
  assert.ok(reply.ok && "result" in reply, JSON.stringify(reply));
  const read = reply.result.data as Record<string, any>;
  assert.equal(read.text, "Make this rounder");
  assert.deepEqual(read.marks[0].pointsAt[0].parts, ["Lid"]);
  assert.equal(reply.result.images?.length, 1);
  // Read, but not dealt with: nobody waits for it twice, and it still counts.
  assert.equal((await ok("wait_for_remark", { waitSeconds: 0 })).remarks.length, 0);
  assert.equal((await ok("list_remarks", {})).total, 1);

  await ok("answer_remark", { packId, remarkId: id, text: "Rounded the lid." });
  const [answered] = packRemarks(packId);
  assert.equal(answered!.state, "answered");
  assert.equal(answered!.answers[0]!.text, "Rounded the lid.");
  assert.equal((await ok("list_models", { packId })).remarks, undefined);
});

test("waiting ends the moment the person says something, also after an answer", async (t) => {
  const { ok, packId } = market(t);
  const waiting = ok("wait_for_remark", { packId, waitSeconds: 20 });
  setTimeout(() => addRemark(packId, { text: "Hello" }), 300);
  const [{ remarkId }] = (await waiting).remarks;
  await ok("read_remark", { packId, remarkId });
  await ok("answer_remark", { packId, remarkId, text: "Hi" });
  answerRemark(packId, remarkId, "person", "And the crate?");
  assert.equal((await ok("wait_for_remark", { waitSeconds: 0 })).remarks.length, 1);
  deleteRemark(packId, remarkId);
  assert.equal((await ok("list_remarks", { state: "all" })).total, 0);
});

test("an empty remark and a picture that is no PNG are refused", (t) => {
  const { packId } = market(t);
  assert.throws(() => addRemark(packId, { text: "  " }), /Write something/);
  assert.throws(() => addRemark(packId, { text: "x" }, new Uint8Array(20)), /PNG/);
  assert.equal(packRemarks(packId).length, 0);
});

test("a thousand remarks still list short", async (t) => {
  const { ok, packId } = market(t);
  for (let index = 0; index < 1000; index++) addRemark(packId, { text: "Change it. ".repeat(300) });
  const listed = await ok("list_remarks", { packId });
  assert.equal(listed.total, 1000);
  assert.ok(JSON.stringify(listed).length < 14_000, `${JSON.stringify(listed).length}`);
});
