import type { z } from "zod";

/**
 * Parse with a shared Zod schema. Throws ZodError (→ 400 VALIDATION_FAILED via the
 * error middleware). Express 5 forwards errors from async handlers automatically.
 */
export function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  return schema.parse(value);
}

/**
 * Validate an outgoing payload against the contract before sending it.
 * Payloads are small, so this runs in production too: a response that breaks
 * the contract (e.g. leaking isCorrect to a student) becomes a 500, not a leak.
 */
export function out<S extends z.ZodType>(schema: S, value: z.input<S>): z.output<S> {
  return schema.parse(value);
}
