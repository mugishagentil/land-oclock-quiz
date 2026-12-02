import { Router } from "express";
import { healthResponseSchema } from "@loc/shared";
import { out } from "../lib/validate.js";

export const healthRouter = Router();

/** GET /api/health → is the API up? GET /api/health?db=1 also pings Postgres. */
healthRouter.get("/", async (req, res) => {
  let db: "up" | "down" | "skipped" = "skipped";
  if (req.query.db === "1") {
    try {
      const { prisma } = await import("../lib/prisma.js");
      await prisma.$queryRaw`SELECT 1`;
      db = "up";
    } catch {
      db = "down";
    }
  }
  res.json(
    out(healthResponseSchema, {
      ok: db !== "down",
      service: "landoclock-quiz-api",
      time: new Date().toISOString(),
      db,
    }),
  );
});
