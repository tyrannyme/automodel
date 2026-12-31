import type { Schema } from "./shapes.ts";

export interface Operation {
  command: string;
  kind: "read" | "write" | "model" | "render" | "review" | "build";
  /** The fields that go by place after the command, of the item if there is `items`. */
  words?: string[];
  /** The list whose fields also work as words and flags. */
  items?: string;
  /** `required`, if left out. */
  pack?: "required" | "optional" | "none";
  /** What it does to what is there. An operation with neither may replace or remove things. */
  changes?: "nothing" | "adds";
  /** It reaches the internet. */
  web?: true;
  /** Only a person's. */
  person?: true;
  /** A repeated request counts only for the caller that made it. */
  perOwner?: true;
  /** It runs scripts. */
  scripts?: true;
  /** The field that makes a read a job. */
  jobWith?: string;
  /** What an MCP client's list shows in full. All, if left out. */
  listedFields?: string[];
  summary: string;
  description: string;
  input: Record<string, Schema>;
  rules?: string[];
  examples?: Record<string, unknown>;
  /** `job`: what that job's operation answers. */
  result: Schema | "job";
  images?: string;
  notPassed?: string;
}
