import { defineHook } from "eve/hooks";
import { captureChatMemory } from "../../src/engine/lib/chat-memory.ts";

export default defineHook({ events: { "*": captureChatMemory } });
