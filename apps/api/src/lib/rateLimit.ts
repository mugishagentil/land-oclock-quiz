import type { NextFunction, Request, Response } from "express";
import { HttpError } from "./errors.js";

/**
 * Small in-memory fixed-window limiter. On Vercel each function instance keeps its
 * own counters, so this is a speed bump, not a hard guarantee; enough for a class.
 */
export function rateLimit(opts: { name: string; max: number; windowMs: number }) {
  const hits = new Map<string, { count: number; reset: number }>();
  return (req: Request, _res: Response, next: NextFunction) => {
    if (process.env.RATE_LIMIT === "off") return next();
    const now = Date.now();
    const key = `${opts.name}:${req.ip ?? "unknown"}`;
    let h = hits.get(key);
    if (!h || h.reset <= now) {
      h = { count: 0, reset: now + opts.windowMs };
      hits.set(key, h);
      if (hits.size > 10_000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
    }
    h.count++;
    if (h.count > opts.max) {
      throw new HttpError(429, "RATE_LIMITED", "Too many requests. Please wait a moment and try again.");
    }
    next();
  };
}
