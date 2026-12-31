import { defineHook } from "eve/hooks";
import { deliveredText } from "../../src/engine/lib/delivered-text.ts";
import { rememberReviewRequest } from "../../src/engine/lib/review-request.ts";

export default defineHook({
  events: {
    "delivery.consumed": (event) => rememberReviewRequest(deliveredText(event)),
  },
});
