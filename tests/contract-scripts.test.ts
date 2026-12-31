import assert from "node:assert/strict";
import { test } from "node:test";
import {
  build,
  cases,
  differences,
  each,
  expected,
  failing,
  refusal,
} from "./contract/scripts/run.ts";

const { scripts, errors } = expected();

test("the example scripts give the models and the words that are written down for them", async () => {
  assert.deepEqual(Object.keys(scripts), cases);
  await each(cases, async (name) => {
    const { answer } = await build(name);
    assert.deepEqual(differences(scripts[name]!, answer), [], name);
  });
});

test("scripts that can't work say what is written down for them", async () => {
  assert.deepEqual(
    Object.keys(errors),
    failing.map(({ name }) => name),
  );
  await each(failing, async (one) => assert.equal(await refusal(one), errors[one.name], one.name));
});
