import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { contract, contractFile } from "../scripts/write-contract.ts";
import { findBrowsers } from "../src/headless/find-browser.ts";
import { runCases } from "./contract/run.ts";
import { buildPage } from "./page.ts";

test("docs/contract/operations.json says what the operations are now", () => {
  assert.ok(
    fs.readFileSync(contractFile, "utf8") === contract(),
    "Run `pnpm contract`, and read what changed: callers rely on it.",
  );
});

test("the command and its MCP server keep to the contract", async (t) => {
  if (findBrowsers().length) await buildPage();
  const cases: Promise<void>[] = [];
  const { skipped, unanswered } = await runCases({
    told: ({ name, wrong }) =>
      void cases.push(t.test(name, () => assert.deepEqual(wrong, [])) as Promise<void>),
  });
  for (const { name, why } of skipped) cases.push(t.test(name, { skip: why }, () => undefined));
  await Promise.all(cases);
  if (!skipped.length) assert.deepEqual(unanswered, [], "Every operation has a case that works");
});
