import { defineHook } from "eve/hooks";
import { deliveredText } from "../../src/engine/lib/delivered-text.ts";
import { rememberPaidGenerations } from "../../src/engine/lib/paid-generations.ts";

export default defineHook({
  events: {
    "delivery.consumed": (event) => rememberPaidGenerations(deliveredText(event)),
  },
});
