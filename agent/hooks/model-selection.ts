import { defineHook } from "eve/hooks";
import { rememberAgentRoles } from "../../src/engine/lib/agent-roles.ts";
import { deliveredText } from "../../src/engine/lib/delivered-text.ts";
import { rememberIncomingModel } from "../../src/engine/lib/model-selection.ts";
import { rememberReasoning } from "../../src/engine/lib/reasoning.ts";

export default defineHook({
  events: {
    "delivery.consumed": (event) => {
      const message = deliveredText(event);
      rememberIncomingModel(message);
      rememberReasoning(message);
      rememberAgentRoles(message);
    },
  },
});
