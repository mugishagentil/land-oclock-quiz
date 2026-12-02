import { Router, type Request, type Response } from "express";
import type { Prisma } from "@prisma/client";
import {
  activityListSchema,
  adminQuizListSchema,
  adminStatsSchema,
  adminUpdateQuizBodySchema,
  adminUpdateUserBodySchema,
  adminUserDetailSchema,
  adminUserListSchema,
  authResponseSchema,
  createUserBodySchema,
  effectiveStatus,
  quizSummarySchema,
  siteSettingsSchema,
  TOKEN_TTL,
  updateSiteSettingsBodySchema,
  type ActivityEntry,
  type AdminUser,
} from "@loc/shared";
import { audit } from "../lib/audit.js";
import { hashPassword, requireAuth, requireRole, toUserDto } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { approvedMail, inviteMail, resetPasswordMail, sendMailLater } from "../lib/mailer.js";
import { prisma } from "../lib/prisma.js";
import { summaryInclude, toSummary } from "../lib/quizService.js";
import { getSettings, saveSettings } from "../lib/settings.js";
import { createToken } from "../lib/tokens.js";
import { out, parse } from "../lib/validate.js";

export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole("ADMIN"));

const PAGE_SIZE = 50;
const DAY = 24 * 3600_000;
const pageOf = (req: Request) => Math.max(1, Math.min(10_000, Number(req.query.page) || 1));
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 100) : undefined);
const iso = (d: Date | null) => (d ? d.toISOString() : null);

type UserWithCount = Prisma.UserGetPayload<{ include: { _count: { select: { quizzes: true } } } }>;
const toAdminUser = (u: UserWithCount): AdminUser => ({
  ...toUserDto(u),
  quizCount: u._count.quizzes,
  createdAt: u.createdAt.toISOString(),
  lastLoginAt: iso(u.lastLoginAt),
});

/** Activity rows with the actor's name attached. */
async function toActivity(rows: Prisma.AuditLogGetPayload<object>[]): Promise<ActivityEntry[]> {
  const ids = [...new Set(rows.map((r) => r.actorId).filter((x): x is string => !!x))];
  const actors = new Map(
    (await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true } })).map((u) => [u.id, u]),
  );
  return rows.map((r) => ({
    id: r.id,
    action: r.action,
    actor: r.actorId ? (actors.get(r.actorId) ?? null) : null,
    targetType: r.targetType,
    targetId: r.targetId,
    meta: r.meta && typeof r.meta === "object" && !Array.isArray(r.meta) ? (r.meta as Record<string, unknown>) : null,
    createdAt: r.createdAt.toISOString(),
  }));
}

/* ---------- overview ---------- */

adminRouter.get("/stats", async (_req, res) => {
  const since = new Date(Date.now() - 7 * DAY);
  const today = new Date(Date.now() - DAY);
  const now = new Date();
  const [users, creators, admins, newThisWeek, pending, suspended, quizzes, players, playersToday, answers, answersToday] =
    await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { role: "TRAINER" } }),
      prisma.user.count({ where: { role: "ADMIN" } }),
      prisma.user.count({ where: { createdAt: { gte: since } } }),
      prisma.user.count({ where: { status: "PENDING" } }),
      prisma.user.count({ where: { status: "SUSPENDED" } }),
      prisma.quiz.findMany({ select: { status: true, archivedAt: true, opensAt: true, closesAt: true } }),
      prisma.player.count(),
      prisma.player.count({ where: { joinedAt: { gte: today } } }),
      prisma.answer.count({ where: { answeredAt: { not: null } } }),
      prisma.answer.count({ where: { answeredAt: { gte: today } } }),
    ]);
  const live = quizzes.filter((q) => !q.archivedAt);
  res.json(
    out(adminStatsSchema, {
      users: { total: users, creators, admins, newThisWeek, pending, suspended },
      quizzes: {
        total: quizzes.length,
        open: live.filter((q) => effectiveStatus(q, now) === "OPEN").length,
        draft: live.filter((q) => q.status === "DRAFT").length,
        closed: live.filter((q) => effectiveStatus(q, now) === "CLOSED").length,
        archived: quizzes.length - live.length,
      },
      players: { total: players, today: playersToday },
      answers: { total: answers, today: answersToday },
    }),
  );
});

/* ---------- users ---------- */

adminRouter.get("/users", async (req, res) => {
  const page = pageOf(req);
  const q = str(req.query.q);
  const role = str(req.query.role);
  const status = str(req.query.status);
  const where: Prisma.UserWhereInput = {
    ...(q && { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] }),
    ...((role === "ADMIN" || role === "TRAINER") && { role }),
    ...((status === "ACTIVE" || status === "PENDING" || status === "SUSPENDED") && { status }),
    ...(req.query.unverified === "1" && { emailVerifiedAt: null }),
  };
  const [total, rows] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      // Pending sign-ups first: they're waiting on the admin.
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { _count: { select: { quizzes: true } } },
    }),
  ]);
  res.json(out(adminUserListSchema, { items: rows.map(toAdminUser), total, page, pageSize: PAGE_SIZE }));
});

adminRouter.get("/users/:id", async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.params.id }, include: { _count: { select: { quizzes: true } } } });
  if (!user) throw new HttpError(404, "NOT_FOUND", "User not found");
  const [quizzes, activity] = await Promise.all([
    prisma.quiz.findMany({ where: { ownerId: user.id }, orderBy: { createdAt: "desc" }, include: summaryInclude }),
    prisma.auditLog.findMany({
      where: { OR: [{ actorId: user.id }, { targetType: "user", targetId: user.id }] },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ]);
  const now = new Date();
  res.json(
    out(adminUserDetailSchema, {
      user: toAdminUser(user),
      quizzes: quizzes.map((q) => toSummary(q, now)),
      activity: await toActivity(activity),
    }),
  );
});

/** Add a creator or admin by hand. Without a password, they get an email to choose one. */
export async function createUserHandler(req: Request, res: Response) {
  const body = parse(createUserBodySchema, req.body);
  if (await prisma.user.findUnique({ where: { email: body.email } })) {
    throw new HttpError(409, "VALIDATION_FAILED", "A user with this email already exists");
  }
  const user = await prisma.user.create({
    data: {
      email: body.email,
      name: body.name,
      role: body.role,
      passwordHash: body.password ? await hashPassword(body.password) : null,
    },
  });
  if (!body.password) {
    const token = await createToken(user.id, "RESET_PASSWORD", TOKEN_TTL.inviteHours);
    sendMailLater(inviteMail(user.email, user.name, token));
  }
  await audit(req, "admin.user.create", { targetType: "user", targetId: user.id, meta: { email: user.email, role: user.role } });
  res.status(201).json(out(authResponseSchema, { user: toUserDto(user) }));
}
adminRouter.post("/users", createUserHandler);

/**
 * Suspend / reactivate / approve, change role, confirm email, sign out everywhere.
 * Admins can't change their own status or role, and the last admin can't be demoted.
 */
adminRouter.patch("/users/:id", async (req, res) => {
  const body = parse(adminUpdateUserBodySchema, req.body);
  const me = req.user!;
  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target) throw new HttpError(404, "NOT_FOUND", "User not found");
  if (target.id === me.id && (body.status !== undefined || body.role !== undefined)) {
    throw new HttpError(403, "FORBIDDEN", "You can't change your own status or role");
  }
  if (body.role === "TRAINER" && target.role === "ADMIN") {
    const admins = await prisma.user.count({ where: { role: "ADMIN", status: "ACTIVE" } });
    if (admins <= 1) throw new HttpError(409, "VALIDATION_FAILED", "There must always be at least one admin");
  }

  const suspend = body.status === "SUSPENDED" && target.status !== "SUSPENDED";
  const approve = body.status === "ACTIVE" && target.status === "PENDING";
  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    if (suspend) {
      // Their open quizzes close (results are kept).
      await tx.quiz.updateMany({ where: { ownerId: target.id, status: "OPEN" }, data: { status: "CLOSED", closedAt: now } });
    }
    return tx.user.update({
      where: { id: target.id },
      data: {
        ...(body.status !== undefined && { status: body.status }),
        ...(body.role !== undefined && { role: body.role }),
        ...(body.emailVerified && !target.emailVerifiedAt && { emailVerifiedAt: now }),
        ...((suspend || body.signOutEverywhere) && { sessionVersion: { increment: 1 } }),
      },
      include: { _count: { select: { quizzes: true } } },
    });
  });

  const meta = { email: target.email };
  if (suspend) await audit(req, "admin.user.suspend", { targetType: "user", targetId: target.id, meta });
  else if (approve) {
    await audit(req, "admin.user.approve", { targetType: "user", targetId: target.id, meta });
    sendMailLater(approvedMail(target.email, target.name));
  } else if (body.status === "ACTIVE" && target.status === "SUSPENDED") {
    await audit(req, "admin.user.reactivate", { targetType: "user", targetId: target.id, meta });
  }
  if (body.role && body.role !== target.role) {
    await audit(req, body.role === "ADMIN" ? "admin.user.make_admin" : "admin.user.remove_admin", { targetType: "user", targetId: target.id, meta });
  }
  if (body.emailVerified && !target.emailVerifiedAt) {
    await audit(req, "admin.user.verify_email", { targetType: "user", targetId: target.id, meta });
  }
  if (body.signOutEverywhere) await audit(req, "admin.user.sign_out", { targetType: "user", targetId: target.id, meta });
  res.json(out(adminUserDetailSchema.shape.user, toAdminUser(updated)));
});

adminRouter.post("/users/:id/send-reset", async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) throw new HttpError(404, "NOT_FOUND", "User not found");
  const token = await createToken(user.id, "RESET_PASSWORD", TOKEN_TTL.resetPasswordHours * 24);
  sendMailLater(resetPasswordMail(user.email, user.name, token, 24));
  await audit(req, "admin.user.send_reset", { targetType: "user", targetId: user.id, meta: { email: user.email } });
  res.status(204).end();
});

/* ---------- all quizzes ---------- */

adminRouter.get("/quizzes", async (req, res) => {
  const page = pageOf(req);
  const q = str(req.query.q);
  const status = str(req.query.status);
  const ownerId = str(req.query.ownerId);
  const now = new Date();
  // Each filter is its own AND clause, so the search's OR and the status's OR don't overwrite each other.
  const and: Prisma.QuizWhereInput[] = [];
  if (q) {
    and.push({
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { code: { equals: q.toUpperCase() } },
        { owner: { email: { contains: q, mode: "insensitive" } } },
        { owner: { name: { contains: q, mode: "insensitive" } } },
      ],
    });
  }
  if (ownerId) and.push({ ownerId });
  if (status === "ARCHIVED") and.push({ archivedAt: { not: null } });
  else if (status) and.push({ archivedAt: null });
  if (status === "DRAFT") and.push({ status: "DRAFT" });
  // OPEN/CLOSED by the clock too: an OPEN quiz past its closing time counts as closed.
  if (status === "OPEN") and.push({ status: "OPEN", OR: [{ closesAt: null }, { closesAt: { gt: now } }] });
  if (status === "CLOSED") and.push({ OR: [{ status: "CLOSED" }, { status: "OPEN", closesAt: { lte: now } }] });
  const where: Prisma.QuizWhereInput = { AND: and };
  const [total, rows] = await Promise.all([
    prisma.quiz.count({ where }),
    prisma.quiz.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { ...summaryInclude, owner: { select: { id: true, name: true, email: true } } },
    }),
  ]);
  res.json(
    out(adminQuizListSchema, {
      items: rows.map((r) => ({ ...toSummary(r, now), owner: r.owner })),
      total,
      page,
      pageSize: PAGE_SIZE,
    }),
  );
});

/** Close / reopen, archive / restore, or move a quiz to another owner. */
adminRouter.patch("/quizzes/:id", async (req, res) => {
  const body = parse(adminUpdateQuizBodySchema, req.body);
  const current = await prisma.quiz.findUnique({ where: { id: req.params.id } });
  if (!current) throw new HttpError(404, "QUIZ_NOT_FOUND", "Quiz not found");
  if (body.status && current.status === "DRAFT") throw new HttpError(409, "VALIDATION_FAILED", "This quiz is still a draft");
  let newOwner: { id: string; email: string } | null = null;
  if (body.ownerId && body.ownerId !== current.ownerId) {
    newOwner = await prisma.user.findUnique({ where: { id: body.ownerId }, select: { id: true, email: true } });
    if (!newOwner) throw new HttpError(400, "VALIDATION_FAILED", "That user doesn't exist");
  }
  const now = new Date();
  const q = await prisma.quiz.update({
    where: { id: current.id },
    data: {
      ...(body.status !== undefined && {
        status: body.status,
        closedAt: body.status === "CLOSED" ? now : null,
        // Reopening by hand clears a closing time that has already passed.
        ...(body.status === "OPEN" && current.closesAt && current.closesAt <= now && { closesAt: null }),
      }),
      ...(body.archived === true && {
        archivedAt: current.archivedAt ?? now,
        status: current.status === "DRAFT" ? "DRAFT" : "CLOSED",
        closedAt: current.closedAt ?? now,
      }),
      ...(body.archived === false && { archivedAt: null }),
      ...(newOwner && { ownerId: newOwner.id }),
    },
    include: summaryInclude,
  });
  const meta = { code: q.code };
  if (body.status) await audit(req, body.status === "OPEN" ? "admin.quiz.reopen" : "admin.quiz.close", { targetType: "quiz", targetId: q.id, meta });
  if (body.archived !== undefined) await audit(req, body.archived ? "admin.quiz.archive" : "admin.quiz.restore", { targetType: "quiz", targetId: q.id, meta });
  if (newOwner) {
    await audit(req, "admin.quiz.transfer", { targetType: "quiz", targetId: q.id, meta: { ...meta, from: current.ownerId, to: newOwner.email } });
  }
  res.json(out(quizSummarySchema, toSummary(q, now)));
});

/* ---------- activity ---------- */

adminRouter.get("/activity", async (req, res) => {
  const page = pageOf(req);
  const type = str(req.query.type); // "user", "quiz", "admin", "mail"
  const actorId = str(req.query.actorId);
  const where: Prisma.AuditLogWhereInput = {
    ...(type && /^[a-z_]+$/.test(type) && { action: { startsWith: `${type}.` } }),
    ...(actorId && { actorId }),
  };
  const [total, rows] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
  ]);
  res.json(out(activityListSchema, { items: await toActivity(rows), total, page, pageSize: PAGE_SIZE }));
});

/* ---------- settings ---------- */

adminRouter.get("/settings", async (_req, res) => {
  res.json(out(siteSettingsSchema, await getSettings()));
});

adminRouter.patch("/settings", async (req, res) => {
  const changes = parse(updateSiteSettingsBodySchema, req.body);
  const saved = await saveSettings(changes, req.user!.id);
  await audit(req, "admin.settings", { meta: changes });
  res.json(out(siteSettingsSchema, saved));
});
