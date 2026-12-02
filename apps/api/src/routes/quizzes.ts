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
import { requireAuth } from "../lib/auth.js";
import { prisma } from "../lib/prisma.js";
import { createQuiz, findOwnedQuiz } from "../lib/quizService.js";
import { out, parse } from "../lib/validate.js";

export const quizzesRouter = Router();
quizzesRouter.use(requireAuth);

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/** GET /api/quizzes: my quizzes (admins see everyone's), newest first. ?archived=1 lists archived ones. */
quizzesRouter.get("/", async (req, res) => {
  const user = req.user!;
  const archived = req.query.archived === "1";
  const quizzes = await prisma.quiz.findMany({
    where: {
      ...(user.role === "ADMIN" ? {} : { ownerId: user.id }),
      archivedAt: archived ? { not: null } : null,
    },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { questions: true, players: true } } },
  });
  res.json(
    out(
      quizListResponseSchema,
      quizzes.map((q) => ({
        id: q.id,
        code: q.code,
        title: q.title,
        status: q.status,
        questionCount: q._count.questions,
        playerCount: q._count.players,
        createdAt: q.createdAt.toISOString(),
        archivedAt: iso(q.archivedAt),
      })),
    ),
  );
});

/** POST /api/quizzes: create from the parsed CSV (re-validated here). */
quizzesRouter.post("/", async (req, res) => {
  const quiz = await createQuiz(req.user!.id, req.body);
  res.status(201).json(out(createQuizResponseSchema, quiz));
});

/** GET /api/quizzes/:id: full quiz with correct answers (trainer view). */
quizzesRouter.get("/:id", async (req, res) => {
  await findOwnedQuiz(req.user!, req.params.id);
  const q = await prisma.quiz.findUniqueOrThrow({
    where: { id: req.params.id },
    include: {
      questions: { orderBy: { position: "asc" }, include: { options: { orderBy: { position: "asc" } } } },
    },
  });
  res.json(
    out(quizDetailSchema, {
      id: q.id,
      code: q.code,
      title: q.title,
      status: q.status,
      createdAt: q.createdAt.toISOString(),
      closedAt: iso(q.closedAt),
      archivedAt: iso(q.archivedAt),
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

/** PATCH /api/quizzes/:id: rename, open/close, or archive/restore. Archiving also closes the quiz. */
quizzesRouter.patch("/:id", async (req, res) => {
  const body = parse(updateQuizBodySchema, req.body);
  const current = await findOwnedQuiz(req.user!, req.params.id);
  const now = new Date();
  const q = await prisma.quiz.update({
    where: { id: req.params.id },
    data: {
      ...(body.title !== undefined && { title: body.title }),
      ...(body.status !== undefined && { status: body.status, closedAt: body.status === "CLOSED" ? now : null }),
      ...(body.archived === true && {
        archivedAt: current.archivedAt ?? now,
        status: "CLOSED",
        closedAt: current.closedAt ?? now,
      }),
      ...(body.archived === false && { archivedAt: null }),
    },
    include: { _count: { select: { questions: true, players: true } } },
  });
  res.json(
    out(quizSummarySchema, {
      id: q.id,
      code: q.code,
      title: q.title,
      status: q.status,
      questionCount: q._count.questions,
      playerCount: q._count.players,
      createdAt: q.createdAt.toISOString(),
      archivedAt: iso(q.archivedAt),
    }),
  );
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
