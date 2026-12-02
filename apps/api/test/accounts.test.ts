import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";
import { authConfigSchema, signupResponseSchema } from "@loc/shared";
import { setGoogleKeysForTests } from "../src/lib/google.js";
import { outbox } from "../src/lib/mailer.js";
import { app, makeUser, prisma, QUESTIONS, request, resetDb, signedIn } from "./helpers.js";

const CLIENT_ID = "test-client.apps.googleusercontent.com";
let privateKey: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];

beforeAll(async () => {
  process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  const jwk: JWK = { ...(await exportJWK(pair.publicKey)), kid: "test-key", alg: "RS256", use: "sig" };
  setGoogleKeysForTests(createLocalJWKSet({ keys: [jwk] }));
});

beforeEach(async () => {
  await resetDb();
  outbox.length = 0;
  await makeUser("admin@test.dev", "ADMIN");
});

/** A Google ID token signed with the test key (standing in for Google's keys). */
function googleToken(claims: Record<string, unknown> = {}, opts: { aud?: string; iss?: string; exp?: string } = {}) {
  return new SignJWT({ email: "ada@gmail.com", email_verified: true, name: "Ada Lovelace", picture: "https://lh3.googleusercontent.com/a/x", ...claims })
    .setProtectedHeader({ alg: "RS256", kid: "test-key" })
    .setSubject((claims.sub as string) ?? "google-uid-1")
    .setIssuer(opts.iss ?? "https://accounts.google.com")
    .setAudience(opts.aud ?? CLIENT_ID)
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? "10m")
    .sign(privateKey);
}

const lastToken = () => {
  const m = outbox.at(-1)?.text.match(/token=([\w-]+)/);
  if (!m) throw new Error("no link in the last email");
  return m[1]!;
};

const signup = (agent: ReturnType<typeof request.agent>, body: Record<string, unknown> = {}) =>
  agent.post("/api/auth/signup").send({ name: "Grace", email: "Grace@Example.com", password: "password123", ...body });

describe("sign-up with email", () => {
  it("creates a signed-in creator, hashes the password and sends a confirmation email", async () => {
    const agent = request.agent(app);
    const res = await signup(agent).expect(201);
    const body = signupResponseSchema.parse(res.body);
    expect(body.pending).toBe(false);
    expect(body.user).toMatchObject({ email: "grace@example.com", role: "TRAINER", status: "ACTIVE", emailVerified: false, hasPassword: true });
    const row = await prisma.user.findUniqueOrThrow({ where: { email: "grace@example.com" } });
    expect(row.passwordHash).not.toContain("password123");
    expect(outbox.at(-1)?.to).toBe("grace@example.com");
    expect(outbox.at(-1)?.text).toContain("/verify-email?token=");
    await agent.get("/api/auth/me").expect(200);
    expect(await prisma.auditLog.count({ where: { action: "user.signup" } })).toBe(1);
  });

  it("refuses a duplicate email, a short password and closed sign-ups", async () => {
    await signup(request.agent(app)).expect(201);
    expect((await signup(request.agent(app))).status).toBe(409);
    expect((await signup(request.agent(app), { email: "b@x.dev", password: "short" })).status).toBe(400);
    await prisma.setting.create({ data: { key: "signupsEnabled", value: false } });
    const closed = await signup(request.agent(app), { email: "c@x.dev" });
    expect(closed.status).toBe(403);
    expect(closed.body.error.code).toBe("SIGNUPS_CLOSED");
  });

  it("quietly ignores bots that fill in the hidden field", async () => {
    const res = await signup(request.agent(app), { website: "http://spam" }).expect(201);
    expect(res.body).toEqual({ user: null, pending: true });
    expect(await prisma.user.count({ where: { email: "grace@example.com" } })).toBe(0);
  });

  it("with approval on, new accounts wait (no session) until an admin approves", async () => {
    await prisma.setting.create({ data: { key: "requireApproval", value: true } });
    const agent = request.agent(app);
    expect((await signup(agent).expect(201)).body).toEqual({ user: null, pending: true });
    await agent.get("/api/auth/me").expect(401);
    const login = await request(app).post("/api/auth/login").send({ email: "grace@example.com", password: "password123" });
    expect(login.body.error.code).toBe("ACCOUNT_PENDING");

    const admin = await signedIn("admin@test.dev");
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "grace@example.com" } });
    await admin.patch(`/api/admin/users/${user.id}`).send({ status: "ACTIVE" }).expect(200);
    expect(outbox.at(-1)?.subject).toMatch(/ready/);
    await request(app).post("/api/auth/login").send({ email: "grace@example.com", password: "password123" }).expect(200);
  });
});

describe("email confirmation", () => {
  it("confirms once; used and unknown links are refused; publishing needs it", async () => {
    const agent = request.agent(app);
    await signup(agent).expect(201);
    const publish = await agent.post("/api/quizzes").send({ title: "Mine", questions: QUESTIONS });
    expect(publish.status).toBe(403);
    expect(publish.body.error.code).toBe("EMAIL_NOT_VERIFIED");
    // drafts are fine before confirming
    await agent.post("/api/quizzes").send({ title: "Mine", questions: QUESTIONS, status: "DRAFT" }).expect(201);

    const token = lastToken();
    await request(app).post("/api/auth/verify-email").send({ token }).expect(204);
    const again = await request(app).post("/api/auth/verify-email").send({ token });
    expect(again.body.error.code).toBe("TOKEN_INVALID");
    await request(app).post("/api/auth/verify-email").send({ token: "x".repeat(43) }).expect(400);
    expect((await agent.get("/api/auth/me")).body.user.emailVerified).toBe(true);
    await agent.post("/api/quizzes").send({ title: "Mine", questions: QUESTIONS }).expect(201);
  });

  it("expired links are refused", async () => {
    await signup(request.agent(app)).expect(201);
    const token = lastToken();
    await prisma.authToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await request(app).post("/api/auth/verify-email").send({ token })).status).toBe(400);
  });

  it("resend is limited to 3 links an hour", async () => {
    const agent = request.agent(app);
    await signup(agent).expect(201);
    await agent.post("/api/auth/resend-verification").expect(204);
    await agent.post("/api/auth/resend-verification").expect(204);
    expect((await agent.post("/api/auth/resend-verification")).status).toBe(429);
  });
});

describe("forgot / reset password", () => {
  it("answers the same for unknown emails, and a reset signs out other sessions", async () => {
    await makeUser("grace@test.dev");
    const otherDevice = await signedIn("grace@test.dev");
    await request(app).post("/api/auth/forgot-password").send({ email: "ghost@test.dev" }).expect(204);
    expect(outbox).toHaveLength(0);
    await request(app).post("/api/auth/forgot-password").send({ email: "grace@test.dev" }).expect(204);
    const token = lastToken();

    const here = request.agent(app);
    const res = await here.post("/api/auth/reset-password").send({ token, newPassword: "new-password-1" }).expect(200);
    expect(res.body.user.email).toBe("grace@test.dev");
    await here.get("/api/auth/me").expect(200); // signed in here
    await otherDevice.get("/api/auth/me").expect(401); // signed out everywhere else
    await request(app).post("/api/auth/login").send({ email: "grace@test.dev", password: "password123" }).expect(401);
    await request(app).post("/api/auth/login").send({ email: "grace@test.dev", password: "new-password-1" }).expect(200);
    expect((await here.post("/api/auth/reset-password").send({ token, newPassword: "another-pw-2" })).status).toBe(400);
  });

  it("changing your password signs out other devices but keeps this one", async () => {
    await makeUser("grace@test.dev");
    const a = await signedIn("grace@test.dev");
    const b = await signedIn("grace@test.dev");
    await a.post("/api/auth/password").send({ currentPassword: "password123", newPassword: "changed-pw-1" }).expect(204);
    await a.get("/api/auth/me").expect(200);
    await b.get("/api/auth/me").expect(401);
  });
});

describe("Continue with Google", () => {
  it("config reports Google when a client ID is set", async () => {
    const cfg = authConfigSchema.parse((await request(app).get("/api/auth/config").expect(200)).body);
    expect(cfg).toEqual({ googleClientId: CLIENT_ID, googleEnabled: true, signupsEnabled: true, defaultTimeLimitSec: 20 });
  });

  it("creates a confirmed creator without a password, then signs the same person in again", async () => {
    const agent = request.agent(app);
    const res = await agent.post("/api/auth/google").send({ credential: await googleToken() }).expect(200);
    expect(res.body.user).toMatchObject({ email: "ada@gmail.com", name: "Ada Lovelace", emailVerified: true, hasPassword: false, googleLinked: true });
    await agent.get("/api/auth/me").expect(200);
    await request(app).post("/api/auth/google").send({ credential: await googleToken() }).expect(200);
    expect(await prisma.user.count({ where: { email: "ada@gmail.com" } })).toBe(1);
    // A Google-only account can't use the password form, and gets a helpful message.
    const login = await request(app).post("/api/auth/login").send({ email: "ada@gmail.com", password: "whatever1" });
    expect(login.status).toBe(401);
    expect(login.body.error.message).toMatch(/Google/);
    // …but can add a password without a current one.
    await agent.post("/api/auth/password").send({ newPassword: "now-i-have-one" }).expect(204);
  });

  it("links Google to an existing confirmed account and keeps its password", async () => {
    await makeUser("ada@gmail.com");
    await request(app).post("/api/auth/google").send({ credential: await googleToken() }).expect(200);
    const row = await prisma.user.findUniqueOrThrow({ where: { email: "ada@gmail.com" } });
    expect(row.googleId).toBe("google-uid-1");
    expect(row.passwordHash).not.toBeNull();
  });

  it("drops the password of an UNconfirmed account it links to (someone else may have set it)", async () => {
    await makeUser("ada@gmail.com", "TRAINER", "attacker-pw", { emailVerifiedAt: null });
    const squatter = await signedIn("ada@gmail.com", "attacker-pw");
    await request(app).post("/api/auth/google").send({ credential: await googleToken() }).expect(200);
    const row = await prisma.user.findUniqueOrThrow({ where: { email: "ada@gmail.com" } });
    expect(row.passwordHash).toBeNull();
    expect(row.emailVerifiedAt).not.toBeNull();
    await squatter.get("/api/auth/me").expect(401);
  });

  it("refuses bad tokens: wrong audience, wrong issuer, expired, unverified email, junk", async () => {
    const tries = [
      await googleToken({}, { aud: "someone-else" }),
      await googleToken({}, { iss: "https://evil.example" }),
      await googleToken({}, { exp: "-1h" }),
      await googleToken({ email_verified: false }),
      "not.a.jwt.at-all-but-long-enough",
    ];
    for (const credential of tries) {
      expect((await request(app).post("/api/auth/google").send({ credential })).status).toBe(401);
    }
    expect(await prisma.user.count({ where: { email: "ada@gmail.com" } })).toBe(0);
  });

  it("refuses suspended accounts and respects the admin switches", async () => {
    await request(app).post("/api/auth/google").send({ credential: await googleToken() }).expect(200);
    await prisma.user.update({ where: { email: "ada@gmail.com" }, data: { status: "SUSPENDED" } });
    const res = await request(app).post("/api/auth/google").send({ credential: await googleToken() });
    expect(res.body.error.code).toBe("ACCOUNT_SUSPENDED");

    await prisma.setting.create({ data: { key: "googleEnabled", value: false } });
    expect((await request(app).get("/api/auth/config")).body.googleEnabled).toBe(false);
    expect((await request(app).post("/api/auth/google").send({ credential: await googleToken({ sub: "x2", email: "new@gmail.com" }) })).status).toBe(403);
  });
});

describe("suspension", () => {
  it("signs the user out at once and closes their open quizzes; data is kept", async () => {
    await makeUser("grace@test.dev");
    const grace = await signedIn("grace@test.dev");
    const quiz = (await grace.post("/api/quizzes").send({ title: "Mine", questions: QUESTIONS }).expect(201)).body;
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "grace@test.dev" } });

    const admin = await signedIn("admin@test.dev");
    await admin.patch(`/api/admin/users/${user.id}`).send({ status: "SUSPENDED" }).expect(200);
    const me = await grace.get("/api/auth/me");
    expect(me.status).toBe(401);
    const login = await request(app).post("/api/auth/login").send({ email: "grace@test.dev", password: "password123" });
    expect(login.body.error.code).toBe("ACCOUNT_SUSPENDED");
    expect((await prisma.quiz.findUniqueOrThrow({ where: { id: quiz.id } })).status).toBe("CLOSED");
    expect(await prisma.question.count({ where: { quizId: quiz.id } })).toBe(3);

    await admin.patch(`/api/admin/users/${user.id}`).send({ status: "ACTIVE" }).expect(200);
    await request(app).post("/api/auth/login").send({ email: "grace@test.dev", password: "password123" }).expect(200);
  });
});
