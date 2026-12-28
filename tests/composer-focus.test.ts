import assert from "node:assert/strict";
import { test } from "node:test";
// @ts-expect-error jsdom ships no types, and @types/jsdom isn't installed.
import { JSDOM } from "jsdom";
import { keepComposerOpen } from "../src/renderer/composer-focus.ts";

test("a press on a button of the conversation leaves the focus in the message box", (t) => {
  const { document } = new JSDOM(
    `<div id="scroll"><p>Text</p><button><span>Deny</span></button></div>
     <form class="chat-composer"><textarea></textarea></form><button id="else">Else</button>`,
  ).window;
  const before = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { value: document, configurable: true });
  t.after(() => {
    if (before) Object.defineProperty(globalThis, "document", before);
    else Reflect.deleteProperty(globalThis, "document");
  });
  const press = (on: string) => {
    let held = false;
    keepComposerOpen({
      target: document.querySelector(on),
      preventDefault: () => (held = true),
    });
    return held;
  };
  document.querySelector("textarea").focus();
  assert.equal(press("#scroll span"), true);
  // Text can be selected, and a press elsewhere takes the focus as ever.
  assert.equal(press("p"), false);
  document.querySelector("#else").focus();
  assert.equal(press("#scroll span"), false);
});
