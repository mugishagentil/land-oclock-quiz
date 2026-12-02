import { Router } from "express";
import { authResponseSchema, changePasswordBodySchema, createUserBodySchema, loginBodySchema } from "@loc/shared";
import {
  endSession,
  hashPassword,
  requireAuth,
  requireRole,
  startSession,
  toUserDto,
  verifyPassword,
} from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { rateLimit } from "../lib/rateLimit.js";
import { out, parse } from "../lib/validate.js";

export const authRouter = Router();

// Compared against when the email is unknown, so a wrong email takes as long as a wrong password.
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword("not-a-real-password"));

authRouter.post("/login", rateLimit({ name: "login", max: 10, windowMs: 60_000 }), async (req, res) => {
  const { email, password } = parse(loginBodySchema, req.body);
  const user = await prisma.user.findUnique({ where: { email } });
  const ok = await verifyPassword(password, user?.passwordHash ?? (await getDummyHash()));
  if (!user || !ok) throw new HttpError(401, "UNAUTHORIZED", "Email or password is incorrect");
  await startSession(res, user);
  res.json(out(authResponseSchema, { user: toUserDto(user) }));
});

authRouter.post("/logout", (_req, res) => {
  endSession(res);
  res.status(204).end();
});

authRouter.get("/me", requireAuth, (req, res) => {
  res.json(out(authResponseSchema, { user: req.user! }));
});

/** POST /api/auth/password: change your own password (needs the current one). */
authRouter.post(
  "/password",
  rateLimit({ name: "password", max: 10, windowMs: 60_000 }),
  requireAuth,
  async (req, res) => {
    const { currentPassword, newPassword } = parse(changePasswordBodySchema, req.body);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    if (!(await verifyPassword(currentPassword, user.passwordHash))) {
      throw new HttpError(400, "VALIDATION_FAILED", "Your current password is incorrect");
    }
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(newPassword) } });
    res.status(204).end();
  },
);

export const usersRouter = Router();

/** ADMIN only: add a trainer (or another admin). */
usersRouter.post("/", requireAuth, requireRole("ADMIN"), async (req, res) => {
  const body = parse(createUserBodySchema, req.body);
  const exists = await prisma.user.findUnique({ where: { email: body.email } });
  if (exists) throw new HttpError(409, "VALIDATION_FAILED", "A user with this email already exists");
  const user = await prisma.user.create({
    data: { email: body.email, name: body.name, role: body.role, passwordHash: await hashPassword(body.password) },
  });
  res.status(201).json(out(authResponseSchema, { user: toUserDto(user) }));
});
