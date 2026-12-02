import { Router, type Request } from "express";
import {
  authConfigSchema,
  authResponseSchema,
  changePasswordBodySchema,
  forgotPasswordBodySchema,
  googleBodySchema,
  loginBodySchema,
  resetPasswordBodySchema,
  signupBodySchema,
  signupResponseSchema,
  tokenBodySchema,
  TOKEN_TTL,
  updateMeBodySchema,
} from "@loc/shared";
import { audit } from "../lib/audit.js";
import {
  assertCanSignIn,
  endSession,
  hashPassword,
  requireAuth,
  signIn,
  startSession,
  toUserDto,
  verifyPassword,
} from "../lib/auth.js";
import { googleClientId } from "../lib/env.js";
import { HttpError } from "../lib/errors.js";
import { verifyGoogleCredential } from "../lib/google.js";
import { resetPasswordMail, sendMailLater, verifyEmailMail, type Mail } from "../lib/mailer.js";
import { prisma } from "../lib/prisma.js";
import { rateLimit } from "../lib/rateLimit.js";
import { getSettings } from "../lib/settings.js";
import { consumeToken, createToken, recentTokenCount } from "../lib/tokens.js";
import { out, parse } from "../lib/validate.js";

export const authRouter = Router();

const HOUR = 3600_000;

// Compared against when the email is unknown, so a wrong email takes as long as a wrong password.
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword("not-a-real-password"));

/** Sends an email without making the request wait; failures go to the log and the activity list. */
function mailLater(req: Request, mail: Mail, userId: string) {
  sendMailLater(mail, (e) =>
    void audit(req, "mail.failed", {
      actorId: null,
      targetType: "user",
      targetId: userId,
      meta: { subject: mail.subject, error: e instanceof Error ? e.message : String(e) },
    }),
  );
}

async function sendVerification(req: Request, user: { id: string; email: string; name: string }) {
  const token = await createToken(user.id, "VERIFY_EMAIL", TOKEN_TTL.verifyEmailHours);
  mailLater(req, verifyEmailMail(user.email, user.name, token), user.id);
}

/** GET /api/auth/config: what the sign-in and sign-up pages can offer. */
authRouter.get("/config", async (_req, res) => {
  const s = await getSettings();
  const clientId = googleClientId();
  res.json(
    out(authConfigSchema, {
      googleClientId: s.googleEnabled ? clientId : null,
      googleEnabled: s.googleEnabled && !!clientId,
      signupsEnabled: s.signupsEnabled,
      defaultTimeLimitSec: s.defaultTimeLimitSec,
    }),
  );
});

/** POST /api/auth/signup: a new creator account with email + password. */
authRouter.post("/signup", rateLimit({ name: "signup", max: 5, windowMs: HOUR }), async (req, res) => {
  const body = parse(signupBodySchema, req.body);
  // Honeypot filled in: a bot. Answer like a normal pending sign-up and do nothing.
  if (body.website) {
    res.status(201).json(out(signupResponseSchema, { user: null, pending: true }));
    return;
  }
  const settings = await getSettings();
  if (!settings.signupsEnabled) throw new HttpError(403, "SIGNUPS_CLOSED", "New sign-ups are closed for now");
  if (await prisma.user.findUnique({ where: { email: body.email } })) {
    throw new HttpError(409, "VALIDATION_FAILED", "An account with this email already exists. Sign in instead.");
  }
  const user = await prisma.user.create({
    data: {
      email: body.email,
      name: body.name,
      passwordHash: await hashPassword(body.password),
      role: "TRAINER",
      status: settings.requireApproval ? "PENDING" : "ACTIVE",
    },
  });
  await audit(req, "user.signup", { actorId: user.id, targetType: "user", targetId: user.id, meta: { method: "email" } });
  await sendVerification(req, user);
  if (user.status === "PENDING") {
    res.status(201).json(out(signupResponseSchema, { user: null, pending: true }));
    return;
  }
  await signIn(res, user);
  res.status(201).json(out(signupResponseSchema, { user: toUserDto(user), pending: false }));
});

authRouter.post("/login", rateLimit({ name: "login", max: 10, windowMs: 60_000 }), async (req, res) => {
  const { email, password } = parse(loginBodySchema, req.body);
  const user = await prisma.user.findUnique({ where: { email } });
  const ok = await verifyPassword(password, user?.passwordHash ?? (await getDummyHash()));
  if (!user || !user.passwordHash || !ok) {
    throw new HttpError(
      401,
      "UNAUTHORIZED",
      user && !user.passwordHash ? "This account uses Google. Choose “Continue with Google”." : "Email or password is incorrect",
    );
  }
  await signIn(res, user);
  res.json(out(authResponseSchema, { user: toUserDto(user) }));
});

/**
 * POST /api/auth/google: the ID token from the "Sign in with Google" button.
 * Known Google account → sign in. Known email → link Google to it. Otherwise → new creator.
 */
authRouter.post("/google", rateLimit({ name: "google", max: 20, windowMs: 60_000 }), async (req, res) => {
  const { credential } = parse(googleBodySchema, req.body);
  const settings = await getSettings();
  if (!settings.googleEnabled) throw new HttpError(403, "FORBIDDEN", "Google sign-in is turned off");
  const g = await verifyGoogleCredential(credential);

  let user = await prisma.user.findUnique({ where: { googleId: g.googleId } });
  if (!user) {
    const byEmail = await prisma.user.findUnique({ where: { email: g.email } });
    if (byEmail) {
      // Google has proved this person owns the email. If the account's email was never
      // confirmed, its password may have been set by someone else: drop it and sign out others.
      const unconfirmed = !byEmail.emailVerifiedAt;
      user = await prisma.user.update({
        where: { id: byEmail.id },
        data: {
          googleId: g.googleId,
          avatarUrl: byEmail.avatarUrl ?? g.picture,
          emailVerifiedAt: byEmail.emailVerifiedAt ?? new Date(),
          ...(unconfirmed && { passwordHash: null, sessionVersion: { increment: 1 } }),
        },
      });
      await audit(req, "user.google_linked", { actorId: user.id, targetType: "user", targetId: user.id, meta: { droppedPassword: unconfirmed } });
    } else {
      if (!settings.signupsEnabled) throw new HttpError(403, "SIGNUPS_CLOSED", "New sign-ups are closed for now");
      user = await prisma.user.create({
        data: {
          email: g.email,
          name: g.name,
          googleId: g.googleId,
          avatarUrl: g.picture,
          emailVerifiedAt: new Date(),
          role: "TRAINER",
          status: settings.requireApproval ? "PENDING" : "ACTIVE",
        },
      });
      await audit(req, "user.signup", { actorId: user.id, targetType: "user", targetId: user.id, meta: { method: "google" } });
      if (user.status === "PENDING") {
        res.status(201).json(out(signupResponseSchema, { user: null, pending: true }));
        return;
      }
    }
  }
  await signIn(res, user);
  res.json(out(signupResponseSchema, { user: toUserDto(user), pending: false }));
});

authRouter.post("/logout", (_req, res) => {
  endSession(res);
  res.status(204).end();
});

authRouter.get("/me", requireAuth, (req, res) => {
  res.json(out(authResponseSchema, { user: req.user! }));
});

/** PATCH /api/auth/me: change your display name. */
authRouter.patch("/me", requireAuth, async (req, res) => {
  const { name } = parse(updateMeBodySchema, req.body);
  const user = await prisma.user.update({ where: { id: req.user!.id }, data: { name } });
  res.json(out(authResponseSchema, { user: toUserDto(user) }));
});

/** POST /api/auth/verify-email: the link from the confirmation email (works signed in or not). */
authRouter.post("/verify-email", rateLimit({ name: "verify", max: 20, windowMs: HOUR }), async (req, res) => {
  const { token } = parse(tokenBodySchema, req.body);
  const userId = await consumeToken(token, "VERIFY_EMAIL");
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.emailVerifiedAt) {
    await prisma.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
    await audit(req, "user.email_verified", { actorId: userId, targetType: "user", targetId: userId });
  }
  res.status(204).end();
});

/** POST /api/auth/resend-verification: at most 3 links per hour. */
authRouter.post("/resend-verification", requireAuth, async (req, res) => {
  const me = req.user!;
  if (me.emailVerified) {
    res.status(204).end();
    return;
  }
  if ((await recentTokenCount(me.id, "VERIFY_EMAIL")) >= 3) {
    throw new HttpError(429, "RATE_LIMITED", "We already sent a few links. Check your spam folder, or try again in an hour.");
  }
  await sendVerification(req, me);
  res.status(204).end();
});

/** POST /api/auth/forgot-password: always 204, so nobody can test which emails have accounts. */
authRouter.post("/forgot-password", rateLimit({ name: "forgot", max: 5, windowMs: HOUR }), async (req, res) => {
  const { email } = parse(forgotPasswordBodySchema, req.body);
  const user = await prisma.user.findUnique({ where: { email } });
  if (user && user.status !== "SUSPENDED" && (await recentTokenCount(user.id, "RESET_PASSWORD")) < 3) {
    const token = await createToken(user.id, "RESET_PASSWORD", TOKEN_TTL.resetPasswordHours);
    mailLater(req, resetPasswordMail(user.email, user.name, token), user.id);
    await audit(req, "user.password_reset_requested", { actorId: null, targetType: "user", targetId: user.id });
  }
  res.status(204).end();
});

/**
 * POST /api/auth/reset-password: the link from the reset (or invite) email. Sets the password,
 * confirms the email (the link proves it), signs out other devices and signs in here.
 */
authRouter.post("/reset-password", rateLimit({ name: "reset", max: 10, windowMs: HOUR }), async (req, res) => {
  const { token, newPassword } = parse(resetPasswordBodySchema, req.body);
  const userId = await consumeToken(token, "RESET_PASSWORD");
  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      passwordHash: await hashPassword(newPassword),
      sessionVersion: { increment: 1 },
      emailVerifiedAt: (await prisma.user.findUniqueOrThrow({ where: { id: userId } })).emailVerifiedAt ?? new Date(),
    },
  });
  await audit(req, "user.password_reset", { actorId: userId, targetType: "user", targetId: userId });
  if (user.status !== "ACTIVE") {
    res.json(out(signupResponseSchema, { user: null, pending: user.status === "PENDING" }));
    return;
  }
  await signIn(res, user);
  res.json(out(signupResponseSchema, { user: toUserDto(user), pending: false }));
});

/**
 * POST /api/auth/password: change your own password. Needs the current one, unless the
 * account has none yet (Google-only). Other devices are signed out; this one stays signed in.
 */
authRouter.post(
  "/password",
  rateLimit({ name: "password", max: 10, windowMs: 60_000 }),
  requireAuth,
  async (req, res) => {
    const { currentPassword, newPassword } = parse(changePasswordBodySchema, req.body);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    if (user.passwordHash) {
      if (!currentPassword || !(await verifyPassword(currentPassword, user.passwordHash))) {
        throw new HttpError(400, "VALIDATION_FAILED", "Your current password is incorrect");
      }
    }
    assertCanSignIn(user);
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(newPassword), sessionVersion: { increment: 1 } },
    });
    await startSession(res, updated);
    await audit(req, "user.password_changed", { targetType: "user", targetId: user.id });
    res.status(204).end();
  },
);
