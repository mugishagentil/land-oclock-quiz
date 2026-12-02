import { beforeEach, describe, expect, it } from "vitest";
import { quizDetailSchema, quizListResponseSchema, quizResultsSchema } from "@loc/shared";
import { app, makeUser, prisma, QUESTIONS, request, resetDb, signedIn } from "./helpers.js";

beforeEach(async () => {
  await resetDb();
  await makeUser("trainer@test.dev");
  await makeUser("other@test.dev");
  await makeUser("admin@test.dev", "ADMIN");
});

describe("auth", () => {
  it("logs in, reads /me, logs out", async () => {
    const agent = await signedIn("trainer@test.dev");
    const me = await agent.get("/api/auth/me").expect(200);
    expect(me.body.user).toMatchObject({ email: "trainer@test.dev", role: "TRAINER" });
    expect(me.body.user.passwordHash).toBeUndefined();
    await agent.post("/api/auth/logout").expect(204);
    await agent.get("/api/auth/me").expect(401);
  });

  it("sets an httpOnly session cookie", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: "trainer@test.dev", password: "password123" });
    expect(res.headers["set-cookie"]?.[0]).toMatch(/loc_session=.*HttpOnly/i);
  });

  it("rejects a wrong password and an unknown email the same way", async () => {
    const a = await request(app).post("/api/auth/login").send({ email: "trainer@test.dev", password: "nope" });
    const b = await request(app).post("/api/auth/login").send({ email: "ghost@test.dev", password: "nope" });
    expect([a.status, b.status]).toEqual([401, 401]);
    expect(a.body.error.message).toBe(b.body.error.message);
  });

  it("rejects a forged session cookie", async () => {
    await request(app).get("/api/quizzes").set("Cookie", "loc_session=abc.def.ghi").expect(401);
  });

  it("only admins can add users", async () => {
    const trainer = await signedIn("trainer@test.dev");
    const body = { email: "new@test.dev", name: "New", password: "password123" };
    await trainer.post("/api/users").send(body).expect(403);
    const admin = await signedIn("admin@test.dev");
    const res = await admin.post("/api/users").send(body).expect(201);
    expect(res.body.user.role).toBe("TRAINER");
    await signedIn("new@test.dev");
  });
});

describe("quizzes", () => {
  it("requires sign-in", async () => {
    await request(app).get("/api/quizzes").expect(401);
    await request(app).post("/api/quizzes").send({}).expect(401);
  });

  it("creates, lists, reads, closes and deletes a quiz", async () => {
    const agent = await signedIn("trainer@test.dev");
    const created = await agent.post("/api/quizzes").send({ title: "Week 3", questions: QUESTIONS }).expect(201);
    expect(created.body.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);

    const list = quizListResponseSchema.parse((await agent.get("/api/quizzes").expect(200)).body);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ title: "Week 3", status: "OPEN", questionCount: 3, playerCount: 0 });

    const detail = quizDetailSchema.parse((await agent.get(`/api/quizzes/${created.body.id}`).expect(200)).body);
    expect(detail.questions[0]!.options.filter((o) => o.isCorrect)).toHaveLength(1);
    expect(detail.questions[0]!.options[1]!.isCorrect).toBe(true);

    const closed = await agent.patch(`/api/quizzes/${created.body.id}`).send({ status: "CLOSED" }).expect(200);
    expect(closed.body.status).toBe("CLOSED");

    await agent.delete(`/api/quizzes/${created.body.id}`).expect(204);
    expect(await prisma.question.count()).toBe(0);
  });

  it("re-validates the body on the server", async () => {
    const agent = await signedIn("trainer@test.dev");
    const bad = { title: "x", questions: [{ text: "Q", options: ["A", "B"], correctIndex: 5, timeLimitSec: 20 }] };
    const res = await agent.post("/api/quizzes").send(bad).expect(400);
    expect(res.body.error.code).toBe("VALIDATION_FAILED");
  });

  it("hides other trainers' quizzes; admins see all", async () => {
    const owner = await signedIn("trainer@test.dev");
    const { body } = await owner.post("/api/quizzes").send({ title: "Mine", questions: QUESTIONS }).expect(201);

    const other = await signedIn("other@test.dev");
    expect((await other.get("/api/quizzes")).body).toEqual([]);
    await other.get(`/api/quizzes/${body.id}`).expect(404);
    await other.patch(`/api/quizzes/${body.id}`).send({ status: "CLOSED" }).expect(404);
    await other.delete(`/api/quizzes/${body.id}`).expect(404);
    await other.get(`/api/quizzes/${body.id}/results.csv`).expect(404);

    const admin = await signedIn("admin@test.dev");
    expect((await admin.get("/api/quizzes")).body).toHaveLength(1);
  });

  it("returns empty results and a CSV with headers for a new quiz", async () => {
    const agent = await signedIn("trainer@test.dev");
    const { body } = await agent.post("/api/quizzes").send({ title: "Mine", questions: QUESTIONS }).expect(201);
    const results = quizResultsSchema.parse((await agent.get(`/api/quizzes/${body.id}/results`).expect(200)).body);
    expect(results.players).toEqual([]);
    expect(results.questions).toHaveLength(3);
    const csv = await agent.get(`/api/quizzes/${body.id}/results.csv`).expect(200);
    expect(csv.headers["content-type"]).toMatch(/text\/csv/);
    expect(csv.headers["content-disposition"]).toContain(`quiz-${body.code}-results.csv`);
  });
});
