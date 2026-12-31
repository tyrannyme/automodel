import { AsyncLocalStorage } from "node:async_hooks";
import type { PlaygroundInput } from "../shared/playground-agent.ts";
import type { FilmRequest } from "../shared/scene-shots.ts";
import type { Renderer } from "./renderer.ts";

/**
 * What the engine gives the operation it is running, for the code too deep to be handed it.
 */
export interface Invocation {
  owner: string;
  /** The job a saved revision belongs to; null for a direct call. */
  jobId: string | null;
  signal: AbortSignal;
  /** Waits for a place among Flesh's jobs. `label` tells those behind what it is. */
  flesh<T>(label: string, run: () => Promise<T>, signal?: AbortSignal): Promise<T>;
  /** Record one effect and return its frame strip and saved clip. */
  effects?(
    request: import("../shared/effects.ts").PreviewRequest,
  ): Promise<import("../shared/effects.ts").PreviewResult & { clip: string }>;
  /** Sends a playground command to whichever renderer is available. */
  playground(input: PlaygroundInput, signal?: AbortSignal): Promise<unknown>;
  /** Films a shot once the renderer is free, saying how far it is. */
  film(request: FilmRequest, signal?: AbortSignal): ReturnType<Renderer["film"]>;
  /** How long one script may run. */
  timeoutMs?: number;
  /** Says how far work on several items is: `3 of 7: Daymark`. */
  progress(done: number, total: number, name: string): void;
}

const invocations = new AsyncLocalStorage<Invocation>();

export const currentInvocation = (): Invocation | undefined => invocations.getStore();

export const runInvocation = <T>(invocation: Invocation, run: () => T): T =>
  invocations.run(invocation, run);
