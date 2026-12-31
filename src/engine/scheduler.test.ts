import assert from "node:assert/strict";
import { test } from "node:test";
import { fleshPlaces } from "./flesh/places.ts";
import { createScheduler } from "./scheduler.ts";

const gib = 1024 ** 3;

test("turns go round the owners, so many jobs of one don't hold up another's single one", async () => {
  const scheduler = createScheduler({ flesh: 1 });
  const order: string[] = [];
  const gate = Promise.withResolvers<void>();
  const job = (owner: string, name: string) =>
    scheduler.use("flesh", { owner, jobId: name }, async () => {
      order.push(name);
      await gate.promise;
    });
  const all = [job("ada", "a1"), job("ada", "a2"), job("ada", "a3"), job("bo", "b1")];
  await Promise.resolve();
  assert.equal(scheduler.ahead("a2"), 1);
  assert.equal(scheduler.ahead("b1"), 2);
  assert.equal(scheduler.ahead("a3"), 3);
  assert.equal(scheduler.ahead("a1"), null);
  // A second turn of the job that runs waits for its own first, not for another job.
  all.push(job("ada", "a1"));
  assert.equal(scheduler.ahead("a1"), null);
  gate.resolve();
  await Promise.all(all);
  assert.deepEqual(order, ["a1", "a2", "b1", "a3", "a1"]);
});

test("a job that gives up leaves the line, and one that fails frees its turn", async () => {
  const scheduler = createScheduler({ flesh: 1 });
  const gate = Promise.withResolvers<void>();
  const first = scheduler.use("flesh", { owner: "ada" }, async () => {
    await gate.promise;
    throw new Error("broken");
  });
  const controller = new AbortController();
  const second = scheduler.use("flesh", { owner: "ada", signal: controller.signal }, async () => 2);
  const third = scheduler.use("flesh", { owner: "ada", jobId: "third" }, async () => 3);
  controller.abort(new Error("cancelled"));
  await assert.rejects(second, /cancelled/);
  assert.equal(scheduler.ahead("third"), 1);
  gate.resolve();
  await assert.rejects(first, /broken/);
  assert.equal(await third, 3);
});

test("two jobs that need the same things never wait for each other", async () => {
  const scheduler = createScheduler({ flesh: 2 });
  let writing = 0;
  const write = (resources: string[]) =>
    scheduler.useAll(resources, { owner: "ada" }, async () => {
      writing += 1;
      assert.equal(writing, 1);
      await new Promise((resolve) => setTimeout(resolve, 5));
      writing -= 1;
    });
  await Promise.all([write(["model:a", "model:b"]), write(["model:b", "model:a"])]);
});

test("an owner's place says how many are ahead, and whose turn it is", async () => {
  const scheduler = createScheduler({ flesh: 1 });
  const gate = Promise.withResolvers<void>();
  const job = (owner: string, label: string, signal?: AbortSignal) =>
    scheduler.use("flesh", { owner, label, signal }, () => gate.promise);
  assert.equal(scheduler.place("flesh", "ada"), null);
  const leaving = new AbortController();
  const all = [job("ada", "Golem build"), job("cy", "Barrel")];
  const gone = job("bo", "Crate", leaving.signal);
  const last = job("di", "Lamp");
  await Promise.resolve();
  const label = "Golem build";
  assert.deepEqual(scheduler.place("flesh", "ada"), { ahead: 0, running: true, label });
  assert.deepEqual(scheduler.place("flesh", "cy"), { ahead: 1, running: false, label });
  assert.deepEqual(scheduler.place("flesh", "di"), { ahead: 3, running: false, label });
  assert.equal(scheduler.place("flesh", "nobody"), null);
  leaving.abort();
  await assert.rejects(gone);
  assert.equal(scheduler.place("flesh", "bo"), null);
  assert.equal(scheduler.place("flesh", "di")!.ahead, 2);
  gate.resolve();
  await Promise.all([...all, last]);
  assert.equal(scheduler.place("flesh", "ada"), null);
});

test("more places take more jobs at once, and a small computer still has one", async () => {
  const scheduler = createScheduler({ flesh: 2 });
  const gate = Promise.withResolvers<void>();
  const started: number[] = [];
  const all = [1, 2, 3].map((job) =>
    scheduler.use("flesh", { owner: "ada" }, async () => {
      started.push(job);
      await gate.promise;
    }),
  );
  await Promise.resolve();
  assert.deepEqual(started, [1, 2]);
  gate.resolve();
  await Promise.all(all);
  assert.deepEqual(started, [1, 2, 3]);
  assert.equal(fleshPlaces(2, 4 * gib), 1);
  assert.ok(fleshPlaces(24, 64 * gib) > fleshPlaces(4, 64 * gib));
  assert.ok(fleshPlaces(24, 64 * gib) > fleshPlaces(24, 8 * gib));
});
