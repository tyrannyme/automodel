import type { z } from "zod";

/**
 * The most text one result may put in an agent's context: about 25K tokens. Tools keep their
 * results far smaller by summarising past a size and letting the agent filter or page
 * (AGENTS.md, "Design for big packs"); this catches the one that doesn't.
 */
export const maxToolResultChars = 100_000;

export const oversizedResultMessage = (chars: number): string =>
  `CatKit withheld this result: it was ${chars.toLocaleString("en")} characters, over the ${maxToolResultChars.toLocaleString("en")} one result may have. The call itself ran; only its result is withheld. Ask for less: pass a filter, a query, a page or specific IDs, or read one item at a time. A result this large is a CatKit bug: tell the person.`;

/** What a caller gets of a tool's output: its data, and its pictures beside it. */
export interface Shown {
  data: unknown;
  images?: { base64: string; mimeType: string }[];
}

export interface Tool<Schema extends z.ZodType = z.ZodType, Result = unknown> {
  /** For callers, unless the operation words its own. */
  description?: string;
  inputSchema: Schema;
  execute(input: z.infer<Schema>, context: { abortSignal: AbortSignal }): Result;
  /** Without it the caller gets the output as it is. */
  show?(output: Awaited<Result>): Shown;
}

/** Declares a tool that works on packs, with its input typed by its schema. */
export const defineTool = <Schema extends z.ZodType, Result>(tool: Tool<Schema, Result>) => tool;

/** The tool's output as its caller gets it, held under maxToolResultChars. */
export function shownOutput(tool: { show?(output: never): Shown }, output: unknown): Shown {
  const { data, images } = tool.show?.(output as never) ?? { data: output };
  const text = JSON.stringify(data) ?? "null";
  if (text.length > maxToolResultChars) throw new Error(oversizedResultMessage(text.length));
  return { data: JSON.parse(text) as unknown, ...(images && { images }) };
}
