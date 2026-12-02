import type { CookieOptions, NextFunction, Request, Response } from "express";
import bcrypt from "bcryptjs";
import { jwtVerify, SignJWT } from "jose";
import type { User as DbUser } from "@prisma/client";
import type { Role, User } from "@loc/shared";
import { isProd, jwtSecret } from "./env.js";
import { HttpError } from "./errors.js";
import { prisma } from "./prisma.js";

export const SESSION_COOKIE = "loc_session";
const SESSION_DAYS = 7;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

export const hashPassword = (pw: string) => bcrypt.hash(pw, 12);
export const verifyPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);

export function cookieOptions(maxAgeDays: number): CookieOptions {
  return {
    httpOnly: true,
    secure: isProd(),
    sameSite: "lax",
    path: "/",
    maxAge: maxAgeDays * 24 * 60 * 60 * 1000,
  };
}

/** The session carries the user's sessionVersion; bumping it signs them out on every device. */
export async function startSession(res: Response, user: { id: string; role: Role; sessionVersion?: number }) {
  const token = await new SignJWT({ role: user.role, sv: user.sessionVersion ?? 0 })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(jwtSecret());
  res.cookie(SESSION_COOKIE, token, cookieOptions(SESSION_DAYS));
}

export function endSession(res: Response) {
  const { maxAge: _ignored, ...opts } = cookieOptions(0);
  res.clearCookie(SESSION_COOKIE, opts);
}

type UserRow = Pick<
  DbUser,
  "id" | "email" | "name" | "role" | "status" | "emailVerifiedAt" | "passwordHash" | "googleId" | "avatarUrl"
>;

/** What the app may know about a user. Never includes the password hash or Google id. */
export const toUserDto = (u: UserRow): User => ({
  id: u.id,
  email: u.email,
  name: u.name,
  role: u.role,
  status: u.status,
  emailVerified: !!u.emailVerifiedAt,
  hasPassword: !!u.passwordHash,
  googleLinked: !!u.googleId,
  avatarUrl: u.avatarUrl,
});

/** Refuses accounts that may not sign in. */
export function assertCanSignIn(user: Pick<DbUser, "status">) {
  if (user.status === "SUSPENDED") {
    throw new HttpError(403, "ACCOUNT_SUSPENDED", "This account is suspended. Contact the Land O'clock team.");
  }
  if (user.status === "PENDING") {
    throw new HttpError(403, "ACCOUNT_PENDING", "Your account is waiting for approval. We'll email you when it's ready.");
  }
}

/** Starts a session after a successful sign-in and records when it happened. */
export async function signIn(res: Response, user: DbUser) {
  assertCanSignIn(user);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await startSession(res, user);
}

/**
 * Loads req.user from the session cookie, or 401. Re-reads the user on every request, so
 * suspending someone or signing them out everywhere works at once.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== "string") throw new HttpError(401, "UNAUTHORIZED", "Please sign in");
  let sub: string | undefined;
  let sv: unknown;
  try {
    ({ payload: { sub, sv } } = await jwtVerify(token, jwtSecret(), { algorithms: ["HS256"] }));
  } catch {
    throw new HttpError(401, "UNAUTHORIZED", "Your session expired. Please sign in again.");
  }
  const user = sub ? await prisma.user.findUnique({ where: { id: sub } }) : null;
  if (!user || (typeof sv === "number" ? sv : 0) !== user.sessionVersion) {
    endSession(res);
    throw new HttpError(401, "UNAUTHORIZED", "Please sign in again");
  }
  if (user.status !== "ACTIVE") {
    endSession(res);
    throw new HttpError(
      401,
      user.status === "SUSPENDED" ? "ACCOUNT_SUSPENDED" : "ACCOUNT_PENDING",
      user.status === "SUSPENDED" ? "This account is suspended" : "Your account is waiting for approval",
    );
  }
  req.user = toUserDto(user);
  next();
}

export const requireRole =
  (role: Role) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (req.user?.role !== role) throw new HttpError(403, "FORBIDDEN", "You don't have access to this");
    next();
  };

/** Publishing needs a confirmed email address (Google accounts are confirmed by Google). */
export function assertVerified(user: User) {
  if (!user.emailVerified) {
    throw new HttpError(403, "EMAIL_NOT_VERIFIED", "Confirm your email address before publishing. Check your inbox for the link.");
  }
}
