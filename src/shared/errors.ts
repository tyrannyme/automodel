/** Why a request failed, for programs: the command's exit codes and an agent's next step follow it. */
export type ErrorCode =
  | "failed"
  | "bad_input"
  | "not_found"
  | "ambiguous"
  | "needs_person"
  | "renderer_unavailable"
  | "missing"
  | "damaged"
  | "engine_unreachable"
  | "claimed"
  | "conflict"
  | "busy"
  | "checks_failed"
  | "script_timeout"
  | "cancelled"
  | "interrupted";

export interface ErrorInfo {
  code: ErrorCode;
  message: string;
  /** One concrete action that moves the caller on. */
  next?: string;
  /** What the code is about: candidates, the claim's holder. */
  details?: Record<string, unknown>;
}

/** Tells them apart from other errors: the built command and its engine are two bundles, each with its own class. */
const mark = Symbol.for("catkit.error");

export class CatkitError extends Error {
  readonly [mark] = true;
  readonly code: ErrorCode;
  readonly next: string | undefined;
  readonly details: Record<string, unknown> | undefined;
  constructor(
    code: ErrorCode,
    message: string,
    next?: string,
    details?: Record<string, unknown>,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "CatkitError";
    this.code = code;
    this.next = next;
    this.details = details;
  }
  /** Electron hands the window an error as this text alone, so it says what to do too. */
  override toString(): string {
    return [this.message, this.next].filter(Boolean).join(" ");
  }
}

/** The caller sent something that can't be right. */
export const badInput = (message: string, next?: string) =>
  new CatkitError("bad_input", message, next);

/** The caller named something that isn't there. */
export const notFound = (message: string, next?: string) =>
  new CatkitError("not_found", message, next);

/** Tools wrap a cause to add what it means for them, so the code may sit deeper. */
function coded(error: unknown): CatkitError | undefined {
  for (let at = error, depth = 0; at instanceof Error && depth < 5; at = at.cause, depth += 1)
    if (mark in at) return at as CatkitError;
  return undefined;
}

/** What a schema refused, in words. By its shape, as the command starts without the schema library. */
function refused(error: unknown): string | undefined {
  if (!(error instanceof Error) || !/^\$?ZodError$/.test(error.name)) return undefined;
  const { issues } = error as unknown as { issues: { path: PropertyKey[]; message: string }[] };
  return issues
    .slice(0, 8)
    .map(({ path, message }) => [path.map(String).join("."), message].filter(Boolean).join(": "))
    .join("\n");
}

export function errorInfo(error: unknown): ErrorInfo {
  const wrong = refused(error);
  if (wrong) return { code: "bad_input", message: wrong };
  const known = coded(error);
  return {
    code: known?.code ?? "failed",
    message: error instanceof Error ? error.message : String(error),
    ...(known?.next && { next: known.next }),
    ...(known?.details && { details: known.details }),
  };
}
