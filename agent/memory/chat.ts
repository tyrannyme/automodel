import { defineMemory } from "eve/memory";
import { chatMemory, chatMemoryScope } from "../../src/engine/lib/chat-memory.ts";

export default defineMemory({
  description: "Persistent, zoomable conversation memory for this CatKit thread.",
  provider: chatMemory,
  scope: chatMemoryScope,
});
