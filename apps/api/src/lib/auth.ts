import type { CookieOptions, NextFunction, Request, Response } from "express";
import bcrypt from "bcryptjs";
import { jwtVerify, SignJWT } from "jose";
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

export async function startSession(res: Response, user: { id: string; role: Role }) {
  const token = await new SignJWT({ role: user.role })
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

export const toUserDto = (u: { id: string; email: string; name: string; role: Role }): User => ({
  id: u.id,
  email: u.email,
  name: u.name,
  role: u.role,
});

/** Loads req.user from the session cookie, or 401. Re-reads the user so deleted users lose access. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== "string") throw new HttpError(401, "UNAUTHORIZED", "Please sign in");
  let sub: string | undefined;
  try {
    ({ payload: { sub } } = await jwtVerify(token, jwtSecret(), { algorithms: ["HS256"] }));
  } catch {
    throw new HttpError(401, "UNAUTHORIZED", "Your session expired. Please sign in again.");
  }
  const user = sub ? await prisma.user.findUnique({ where: { id: sub } }) : null;
  if (!user) throw new HttpError(401, "UNAUTHORIZED", "Please sign in");
  req.user = toUserDto(user);
  next();
}

export const requireRole =
  (role: Role) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (req.user?.role !== role) throw new HttpError(403, "FORBIDDEN", "You don't have access to this");
    next();
  };
