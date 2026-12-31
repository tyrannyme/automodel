import { defineSandbox } from "eve/sandbox";
import { ChatAttachments } from "../src/engine/lib/chat-attachments.ts";

export const environment = ChatAttachments.environment();
export default defineSandbox(() => environment.open());
