import { beforeEach, describe, expect, it } from "vitest";
import { adminStatsSchema, adminUserDetailSchema, adminUserListSchema, siteSettingsSchema } from "@loc/shared";
import { outbox } from "../src/lib/mailer.js";
import { app, makeUser, prisma, QUESTIONS, request, resetDb, signedIn } from "./helpers.js";

type Agent = ReturnType<typeof request.agent>;
let admin: Agent;
let adminId: string;
let creatorId: string;

beforeEach(async () => {
  await resetDb();
  outbox.length = 0;
  adminId = (await makeUser("admin@test.dev", "ADMIN")).id;
  creatorId = (await makeUser("creator@test.dev")).id;
  admin = await signedIn("admin@test.dev");
});

describe("admin console: access", () => {
  it("creators get 403 on every admin route; signed-out users 401", async () => {
    const creator = await signedIn("creator@test.dev");
    const routes: Array<[string, string]> = [
      ["get", "/api/admin/stats"],
      ["get", "/api/admin/users"],
      ["get", `/api/admin/users/${creatorId}`],
      ["patch", `/api/admin/users/${creatorId}`],
      ["post", "/api/admin/users"],
      ["post", `/api/admin/users/${creatorId}/send-reset`],
      ["get", "/api/admin/quizzes"],
      ["patch", "/api/admin/quizzes/x"],
      ["get", "/api/admin/activity"],
      ["get", "/api/admin/settings"],
      ["patch", "/api/admin/settings"],
    ];
    for (const [method, path] of routes) {
      expect((await (creator as any)[method](path).send({})).status, path).toBe(403);
      expect((await (request(app) as any)[method](path).send({})).status, path).toBe(401);
    }
  });
});

describe("admin console: users", () => {
  it("lists, searches and filters users with their quiz counts", async () => {
    const creator = await signedIn("creator@test.dev");
    await creator.post("/api/quizzes").send({ title: "Mine", questions: QUESTIONS }).expect(201);
    const all = adminUserListSchema.parse((await admin.get("/api/admin/users").expect(200)).body);
    expect(all.total).toBe(2);
    const found = adminUserListSchema.parse((await admin.get("/api/admin/users?q=CREATOR").expect(200)).body);
    expect(found.items).toHaveLength(1);
    expect(found.items[0]).toMatchObject({ email: "creator@test.dev", quizCount: 1 });
    expect(JSON.stringify(found)).not.toContain("passwordHash");
    const admins = adminUserListSchema.parse((await admin.get("/api/admin/users?role=ADMIN").expect(200)).body);
    expect(admins.items.map((u) => u.email)).toEqual(["admin@test.dev"]);
  });

  it("shows a user's quizzes and activity", async () => {
    const creator = await signedIn("creator@test.dev");
    await creator.post("/api/quizzes").send({ title: "Mine", questions: QUESTIONS }).expect(201);
    const d = adminUserDetailSchema.parse((await admin.get(`/api/admin/users/${creatorId}`).expect(200)).body);
    expect(d.quizzes.map((q) => q.title)).toEqual(["Mine"]);
    expect(d.activity.map((a) => a.action)).toContain("quiz.publish");
  });

  it("can't change their own status or role, and the last admin can't be demoted", async () => {
    expect((await admin.patch(`/api/admin/users/${adminId}`).send({ status: "SUSPENDED" })).status).toBe(403);
    expect((await admin.patch(`/api/admin/users/${adminId}`).send({ role: "TRAINER" })).status).toBe(403);
    await admin.patch(`/api/admin/users/${creatorId}`).send({ role: "ADMIN" }).expect(200);
    const second = await signedIn("creator@test.dev");
    await second.get("/api/admin/stats").expect(200);
    await second.patch(`/api/admin/users/${adminId}`).send({ role: "TRAINER" }).expect(200);
    // now creator@ is the only admin; nobody else can demote them, and they can't demote themselves
    expect((await second.patch(`/api/admin/users/${creatorId}`).send({ role: "TRAINER" })).status).toBe(403);
  });

  it("confirms an email, signs a user out everywhere, sends a reset link", async () => {
    await makeUser("new@test.dev", "TRAINER", "password123", { emailVerifiedAt: null });
    const id = (await prisma.user.findUniqueOrThrow({ where: { email: "new@test.dev" } })).id;
    const session = await signedIn("new@test.dev");
    const v = await admin.patch(`/api/admin/users/${id}`).send({ emailVerified: true }).expect(200);
    expect(v.body.emailVerified).toBe(true);
    await admin.patch(`/api/admin/users/${id}`).send({ signOutEverywhere: true }).expect(200);
    await session.get("/api/auth/me").expect(401);
    await admin.post(`/api/admin/users/${id}/send-reset`).expect(204);
    expect(outbox.at(-1)).toMatchObject({ to: "new@test.dev" });
    expect(outbox.at(-1)?.text).toContain("24 hours");
  });

  it("adds a user by hand: with a password, or with an emailed link to choose one", async () => {
    await admin.post("/api/admin/users").send({ email: "pw@test.dev", name: "Pw", password: "password123" }).expect(201);
    await signedIn("pw@test.dev");
    const res = await admin.post("/api/admin/users").send({ email: "Invite@Test.dev", name: "Invited", role: "ADMIN" }).expect(201);
    expect(res.body.user).toMatchObject({ email: "invite@test.dev", role: "ADMIN", hasPassword: false });
    const token = outbox.at(-1)!.text.match(/token=([\w-]+)/)![1]!;
    const agent = request.agent(app);
    await agent.post("/api/auth/reset-password").send({ token, newPassword: "chosen-pw-1" }).expect(200);
    await agent.get("/api/admin/stats").expect(200);
    expect((await admin.post("/api/admin/users").send({ email: "pw@test.dev", name: "Again" })).status).toBe(409);
  });

  it("every admin action is in the activity log", async () => {
    await admin.patch(`/api/admin/users/${creatorId}`).send({ status: "SUSPENDED" }).expect(200);
    await admin.patch(`/api/admin/users/${creatorId}`).send({ status: "ACTIVE" }).expect(200);
    await admin.patch("/api/admin/settings").send({ requireApproval: true }).expect(200);
    const log = (await admin.get("/api/admin/activity?type=admin").expect(200)).body;
    expect(log.items.map((a: { action: string }) => a.action)).toEqual(["admin.settings", "admin.user.reactivate", "admin.user.suspend"]);
    expect(log.items[2].actor.email).toBe("admin@test.dev");
  });
});

describe("admin console: quizzes, stats, settings", () => {
  it("sees every quiz; can close, archive, restore and move it to another owner", async () => {
    const creator = await signedIn("creator@test.dev");
    const quiz = (await creator.post("/api/quizzes").send({ title: "Theirs", questions: QUESTIONS }).expect(201)).body;
    const list = (await admin.get("/api/admin/quizzes?q=theirs").expect(200)).body;
    expect(list.items[0]).toMatchObject({ title: "Theirs", owner: { email: "creator@test.dev" } });
    expect((await admin.get(`/api/admin/quizzes?q=${quiz.code}`)).body.items).toHaveLength(1);

    await admin.patch(`/api/admin/quizzes/${quiz.id}`).send({ status: "CLOSED" }).expect(200);
    expect((await admin.get("/api/admin/quizzes?status=CLOSED")).body.total).toBe(1);
    // Search and status together: both apply (neither overwrites the other).
    await creator.post("/api/quizzes").send({ title: "Other closed one", questions: QUESTIONS }).expect(201);
    expect((await admin.get("/api/admin/quizzes?status=CLOSED&q=theirs")).body.total).toBe(1);
    expect((await admin.get("/api/admin/quizzes?status=OPEN&q=theirs")).body.total).toBe(0);
    await admin.patch(`/api/admin/quizzes/${quiz.id}`).send({ archived: true }).expect(200);
    expect((await admin.get("/api/admin/quizzes?status=ARCHIVED")).body.total).toBe(1);
    await admin.patch(`/api/admin/quizzes/${quiz.id}`).send({ archived: false, ownerId: adminId }).expect(200);
    expect((await admin.get("/api/quizzes")).body.map((q: { id: string }) => q.id)).toEqual([quiz.id]);
    expect((await creator.get(`/api/quizzes/${quiz.id}`)).status).toBe(404);
    expect((await admin.patch(`/api/admin/quizzes/${quiz.id}`).send({ ownerId: "nobody" })).status).toBe(400);
  });

  it("stats count users, quizzes, players and answers", async () => {
    const creator = await signedIn("creator@test.dev");
    const quiz = (await creator.post("/api/quizzes").send({ title: "Mine", questions: QUESTIONS }).expect(201)).body;
    await creator.post("/api/quizzes/draft").send({ title: "Draft", questions: [] }).expect(201);
    await request.agent(app).post(`/api/play/${quiz.code}/join`).send({ nickname: "Aline" }).expect(201);
    const s = adminStatsSchema.parse((await admin.get("/api/admin/stats").expect(200)).body);
    expect(s.users).toMatchObject({ total: 2, creators: 1, admins: 1, newThisWeek: 2, pending: 0, suspended: 0 });
    expect(s.quizzes).toMatchObject({ total: 2, open: 1, draft: 1, closed: 0, archived: 0 });
    expect(s.players).toEqual({ total: 1, today: 1 });
  });

  it("reads and saves settings", async () => {
    const before = siteSettingsSchema.parse((await admin.get("/api/admin/settings").expect(200)).body);
    expect(before).toEqual({ signupsEnabled: true, requireApproval: false, googleEnabled: true, maxQuizzesPerCreator: 50, defaultTimeLimitSec: 20 });
    const after = (await admin.patch("/api/admin/settings").send({ signupsEnabled: false, maxQuizzesPerCreator: 10 }).expect(200)).body;
    expect(after).toMatchObject({ signupsEnabled: false, maxQuizzesPerCreator: 10 });
    expect((await request(app).get("/api/auth/config")).body.signupsEnabled).toBe(false);
    expect((await admin.patch("/api/admin/settings").send({ maxQuizzesPerCreator: 0 })).status).toBe(400);
  });
});
