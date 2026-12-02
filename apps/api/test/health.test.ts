import request from "supertest";
import { describe, expect, it } from "vitest";
import { apiErrorSchema, healthResponseSchema } from "@loc/shared";
import { createApp } from "../src/app.js";

const app = createApp();

describe("API skeleton", () => {
  it("GET /api/health returns the shared health shape", async () => {
    const res = await request(app).get("/api/health").expect(200);
    expect(healthResponseSchema.parse(res.body)).toMatchObject({ ok: true, db: "skipped" });
  });

  it("unknown routes return the shared error shape", async () => {
    const res = await request(app).get("/api/nope").expect(404);
    expect(apiErrorSchema.parse(res.body).error.code).toBe("NOT_FOUND");
  });

  it("bad JSON bodies return VALIDATION_FAILED", async () => {
    const res = await request(app)
      .post("/api/health")
      .set("Content-Type", "application/json")
      .send("{not json")
      .expect(400);
    expect(res.body.error.code).toBe("VALIDATION_FAILED");
  });

  it("does not advertise Express", async () => {
    const res = await request(app).get("/api/health");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });
});
