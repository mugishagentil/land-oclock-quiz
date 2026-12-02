import { apiErrorSchema, type ErrorCode } from "@loc/shared";
import type { z } from "zod";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: ErrorCode | "NETWORK",
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

/**
 * Typed fetch for /api. Every response is validated against the shared Zod
 * schema, so a contract mismatch shows up immediately as an error in dev.
 */
export async function api<S extends z.ZodType>(
  path: string,
  schema: S,
  init: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<z.infer<S>> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers: init.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      credentials: "same-origin",
      signal: init.signal,
    });
  } catch (err) {
    throw new ApiError(0, "NETWORK", "Can't reach the server. Check your connection.", err);
  }

  if (res.status === 204) return schema.parse(undefined);
  const json: unknown = await res.json().catch((err) => {
    // A cancelled request (e.g. the page navigated away) is not a contract problem.
    if (init.signal?.aborted) throw err;
    return null;
  });

  if (!res.ok) {
    const parsed = apiErrorSchema.safeParse(json);
    if (parsed.success) {
      const e = parsed.data.error;
      throw new ApiError(res.status, e.code, e.message, e.details);
    }
    throw new ApiError(res.status, "INTERNAL", `Request failed (${res.status})`);
  }

  const data = schema.safeParse(json);
  if (!data.success) {
    console.error("API contract mismatch", path, data.error.issues);
    throw new ApiError(res.status, "INTERNAL", "Unexpected response from the server", data.error.issues);
  }
  return data.data;
}
