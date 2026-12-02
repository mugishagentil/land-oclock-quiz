import { Router } from "express";
import {
  comparePlayers,
  createQuizResponseSchema,
  quizDetailSchema,
  quizListResponseSchema,
  quizResultsSchema,
  quizSummarySchema,
  toCsv,
  updateQuizBodySchema,
  type QuizResults,
} from "@loc/shared";
import { audit } from "../lib/audit.js";
import { assertVerified, requireAuth } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import {
  assertCanCreate,
  createDraft,
  createQuiz,
  duplicateQuiz,
  findOwnedQuiz,
  publishProblems,
  replaceContent,
  summaryInclude,
  toSummary,
} from "../lib/quizService.js";
import { out, parse } from "../lib/validate.js";

export const quizzesRouter = Router();
quizzesRouter.use(requireAuth);

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/**
 * GET /api/quizzes: MY quizzes, newest first (admins too: everyone's quizzes are in the
 * admin console). ?archived=1 lists archived ones.
 */
quizzesRouter.get("/", async (req, res) => {
  const archived = req.query.archived === "1";
  const quizzes = await prisma.quiz.findMany({
    where: { ownerId: req.user!.id, archivedAt: archived ? { not: null } : null },
    orderBy: { createdAt: "desc" },
    include: summaryInclude,
  });
  const now = new Date();
  res.json(out(quizListResponseSchema, quizzes.map((q) => toSummary(q, now))));
});

/** POST /api/quizzes: a complete quiz (upload). Published straight away unless status is DRAFT. */
quizzesRouter.post("/", async (req, res) => {
  const user = req.user!;
  await assertCanCreate(user);
  if (req.body?.status !== "DRAFT") assertVerified(user);
  const quiz = await createQuiz(user.id, req.body);
  await audit(req, req.body?.status === "DRAFT" ? "quiz.create" : "quiz.publish", { targetType: "quiz", targetId: quiz.id, meta: { code: quiz.code, via: "upload" } });
  res.status(201).json(out(createQuizResponseSchema, quiz));
});

/** POST /api/quizzes/draft: save an unfinished quiz from the builder (hidden from players). */
quizzesRouter.post("/draft", async (req, res) => {
  await assertCanCreate(req.user!);
  const quiz = await createDraft(req.user!.id, req.body);
  await audit(req, "quiz.create", { targetType: "quiz", targetId: quiz.id, meta: { code: quiz.code, via: "builder" } });
  res.status(201).json(out(createQuizResponseSchema, quiz));
});

/** GET /api/quizzes/:id: full quiz with correct answers and settings (creator view). */
quizzesRouter.get("/:id", async (req, res) => {
  await findOwnedQuiz(req.user!, req.params.id);
  const q = await prisma.quiz.findUniqueOrThrow({
    where: { id: req.params.id },
    include: {
      owner: { select: { id: true, name: true, email: true } },
      _count: { select: { players: true } },
      questions: { orderBy: { position: "asc" }, include: { options: { orderBy: { position: "asc" } } } },
    },
  });
  const summary = toSummary({ ...q, _count: { questions: q.questions.length, players: q._count.players } });
  res.json(
    out(quizDetailSchema, {
      id: q.id,
      code: q.code,
      title: q.title,
      status: summary.status,
      createdAt: q.createdAt.toISOString(),
      closedAt: iso(q.closedAt),
      archivedAt: iso(q.archivedAt),
      publishedAt: iso(q.publishedAt),
      playerCount: q._count.players,
      editable: q._count.players === 0,
      owner: q.owner,
      defaultTimeLimitSec: q.defaultTimeLimitSec,
      revealSec: q.revealSec,
      opensAt: iso(q.opensAt),
      closesAt: iso(q.closesAt),
      totalTimeLimitSec: q.totalTimeLimitSec,
      questions: q.questions.map((qq) => ({
        id: qq.id,
        position: qq.position,
        text: qq.text,
        timeLimitSec: qq.timeLimitSec,
        options: qq.options.map((o) => ({ id: o.id, position: o.position, text: o.text, isCorrect: o.isCorrect })),
      })),
    }),
  );
});

/** PUT /api/quizzes/:id/content: replace the title and questions (only while nobody has played). */
quizzesRouter.put("/:id/content", async (req, res) => {
  const quiz = await findOwnedQuiz(req.user!, req.params.id);
  if (quiz.archivedAt) throw new HttpError(409, "VALIDATION_FAILED", "Restore this quiz before editing it");
  await replaceContent(quiz.id, req.body);
  // An open quiz that now has unfinished questions goes back to being a draft.
  if (quiz.status !== "DRAFT" && (await publishProblems(quiz.id)).length) {
    await prisma.quiz.update({ where: { id: quiz.id }, data: { status: "DRAFT" } });
  }
  res.status(204).end();
});

/** POST /api/quizzes/:id/publish: check every question, then open it to players. */
quizzesRouter.post("/:id/publish", async (req, res) => {
  const quiz = await findOwnedQuiz(req.user!, req.params.id);
  assertVerified(req.user!);
  if (quiz.archivedAt) throw new HttpError(409, "VALIDATION_FAILED", "Restore this quiz before publishing it");
  const problems = await publishProblems(quiz.id);
  if (problems.length) {
    throw new HttpError(400, "VALIDATION_FAILED", `${problems.length === 1 ? "1 thing needs" : `${problems.length} things need`} fixing before you publish`, problems);
  }
  const now = new Date();
  const q = await prisma.quiz.update({
    where: { id: quiz.id },
    data: { status: "OPEN", publishedAt: quiz.publishedAt ?? now, closedAt: null },
    include: summaryInclude,
  });
  await audit(req, "quiz.publish", { targetType: "quiz", targetId: quiz.id, meta: { code: quiz.code } });
  res.json(out(quizSummarySchema, toSummary(q, now)));
});

/** POST /api/quizzes/:id/duplicate: a new draft copy (new code, no players). */
quizzesRouter.post("/:id/duplicate", async (req, res) => {
  const quiz = await findOwnedQuiz(req.user!, req.params.id);
  await assertCanCreate(req.user!);
  const copy = await duplicateQuiz(quiz.id, req.user!.id);
  await audit(req, "quiz.duplicate", { targetType: "quiz", targetId: copy.id, meta: { from: quiz.code, code: copy.code } });
  res.status(201).json(out(createQuizResponseSchema, copy));
});

/**
 * PATCH /api/quizzes/:id: rename, open/close, archive/restore, timers and schedule.
 * Archiving also closes the quiz. Opening by hand clears a schedule that would keep it shut.
 */
quizzesRouter.patch("/:id", async (req, res) => {
  const body = parse(updateQuizBodySchema, req.body);
  const current = await findOwnedQuiz(req.user!, req.params.id);
  const now = new Date();

  if (body.status && current.status === "DRAFT") {
    throw new HttpError(409, "VALIDATION_FAILED", "Publish this quiz first");
  }
  const date = (v: string | null | undefined, fallback: Date | null) => (v === undefined ? fallback : v === null ? null : new Date(v));
  let opensAt = date(body.opensAt, current.opensAt);
  let closesAt = date(body.closesAt, current.closesAt);
  if (body.closesAt && closesAt! <= now) throw new HttpError(400, "VALIDATION_FAILED", "Pick a closing time in the future");
  if (opensAt && closesAt && closesAt <= opensAt) {
    throw new HttpError(400, "VALIDATION_FAILED", "The closing time must be after the opening time");
  }
  if (body.status === "OPEN") {
    if (closesAt && closesAt <= now) closesAt = null;
    if (opensAt && opensAt > now && body.opensAt === undefined) opensAt = null;
  }

  if (body.applyTimeLimitSec !== undefined) {
    if ((await prisma.player.count({ where: { quizId: current.id } })) > 0) {
      throw new HttpError(409, "QUIZ_HAS_PLAYERS", "People have already played this quiz, so its timers can't change. Duplicate it to make an editable copy.");
    }
    await prisma.question.updateMany({ where: { quizId: current.id }, data: { timeLimitSec: body.applyTimeLimitSec } });
  }

  const q = await prisma.quiz.update({
    where: { id: req.params.id },
    data: {
      ...(body.title !== undefined && { title: body.title }),
      ...(body.status !== undefined && { status: body.status, closedAt: body.status === "CLOSED" ? now : null }),
      ...(body.archived === true && {
        archivedAt: current.archivedAt ?? now,
        status: current.status === "DRAFT" ? "DRAFT" : "CLOSED",
        closedAt: current.closedAt ?? now,
      }),
      ...(body.archived === false && { archivedAt: null }),
      ...(body.defaultTimeLimitSec !== undefined && { defaultTimeLimitSec: body.defaultTimeLimitSec }),
      ...(body.applyTimeLimitSec !== undefined && { defaultTimeLimitSec: body.applyTimeLimitSec }),
      ...(body.revealSec !== undefined && { revealSec: body.revealSec }),
      ...(body.totalTimeLimitSec !== undefined && { totalTimeLimitSec: body.totalTimeLimitSec }),
      opensAt,
      closesAt,
    },
    include: summaryInclude,
  });
  if (body.archived !== undefined) {
    await audit(req, body.archived ? "quiz.archive" : "quiz.restore", { targetType: "quiz", targetId: q.id, meta: { code: q.code } });
  }
  res.json(out(quizSummarySchema, toSummary(q, now)));
});

// There is deliberately no DELETE route: quizzes and their results are kept forever.
// "Archive" (PATCH { archived: true }) hides and closes a quiz instead.

async function buildResults(quizId: string): Promise<{ results: QuizResults; questionTexts: string[] }> {
  const quiz = await prisma.quiz.findUniqueOrThrow({
    where: { id: quizId },
    include: {
      questions: { orderBy: { position: "asc" }, include: { options: true } },
      players: { include: { answers: true } },
    },
  });
  const optionText = new Map(quiz.questions.flatMap((q) => q.options.map((o) => [o.id, o.text] as const)));
  const players = quiz.players.slice().sort(comparePlayers);

  const results: QuizResults = {
    players: players.map((p, i) => {
      const byQuestion = new Map(p.answers.map((a) => [a.questionId, a]));
      return {
        rank: i + 1,
        nickname: p.nickname,
        score: p.score,
        correctCount: p.correctCount,
        finishedAt: iso(p.finishedAt),
        answers: quiz.questions.flatMap((q) => {
          const a = byQuestion.get(q.id);
          if (!a?.answeredAt) return [];
          return [
            {
              questionId: q.id,
              optionText: a.optionId ? (optionText.get(a.optionId) ?? null) : null,
              isCorrect: a.isCorrect,
              elapsedMs: a.elapsedMs,
              points: a.points,
            },
          ];
        }),
      };
    }),
    questions: quiz.questions.map((q) => {
      const answered = quiz.players.flatMap((p) => p.answers.filter((a) => a.questionId === q.id && a.answeredAt));
      const timed = answered.filter((a) => a.optionId && a.elapsedMs != null);
      return {
        id: q.id,
        position: q.position,
        text: q.text,
        answeredCount: answered.length,
        correctCount: answered.filter((a) => a.isCorrect).length,
        avgElapsedMs: timed.length
          ? Math.round(timed.reduce((s, a) => s + (a.elapsedMs ?? 0), 0) / timed.length)
          : null,
      };
    }),
  };
  return { results, questionTexts: quiz.questions.map((q) => q.text) };
}

/** GET /api/quizzes/:id/results: ranked players and per-question stats. */
quizzesRouter.get("/:id/results", async (req, res) => {
  await findOwnedQuiz(req.user!, req.params.id);
  const { results } = await buildResults(req.params.id);
  res.json(out(quizResultsSchema, results));
});

/** GET /api/quizzes/:id/results.csv: spreadsheet download. */
quizzesRouter.get("/:id/results.csv", async (req, res) => {
  const quiz = await findOwnedQuiz(req.user!, req.params.id);
  const { results } = await buildResults(quiz.id);
  const rows = results.players.map((p) => {
    const row: Record<string, string | number> = {
      Rank: p.rank,
      Nickname: p.nickname,
      Score: p.score,
      Correct: `${p.correctCount}/${results.questions.length}`,
      Finished: p.finishedAt ?? "not finished",
    };
    const byQ = new Map(p.answers.map((a) => [a.questionId, a]));
    results.questions.forEach((q, i) => {
      const a = byQ.get(q.id);
      row[`Q${i + 1}: ${q.text}`] = !a ? "" : `${a.optionText ?? "(no answer)"} ${a.isCorrect ? "✓" : "✗"}`;
    });
    return row;
  });
  res
    .type("text/csv; charset=utf-8")
    .attachment(`quiz-${quiz.code}-results.csv`)
    .send("﻿" + (rows.length ? toCsv(rows) : "Rank,Nickname,Score,Correct,Finished\r\n"));
});
