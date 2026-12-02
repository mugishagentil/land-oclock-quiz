import { createHash, randomBytes } from "node:crypto";
import { Router, type Request } from "express";
import { Prisma, type Player, type Quiz } from "@prisma/client";
import {
  answerBodySchema,
  answerResponseSchema,
  comparePlayers,
  isLate,
  joinBodySchema,
  joinResponseSchema,
  leaderboardResponseSchema,
  playStateSchema,
  points,
  publicQuizSchema,
  quizCodeSchema,
  shuffle,
  type PlayState,
} from "@loc/shared";
import { cookieOptions } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { rateLimit } from "../lib/rateLimit.js";
import { out, parse } from "../lib/validate.js";

export const playRouter = Router();

const PLAYER_COOKIE_DAYS = 2;
const playerCookie = (code: string) => `loc_p_${code}`;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

async function loadQuiz(rawCode: unknown): Promise<Quiz> {
  const code = quizCodeSchema.safeParse(rawCode);
  const quiz = code.success ? await prisma.quiz.findUnique({ where: { code: code.data } }) : null;
  if (!quiz || quiz.status === "DRAFT") throw new HttpError(404, "QUIZ_NOT_FOUND", "No quiz with this code");
  return quiz;
}

async function findPlayer(req: Request, quiz: Quiz): Promise<Player | null> {
  const token = req.cookies?.[playerCookie(quiz.code)];
  if (typeof token !== "string" || token.length < 20) return null;
  const player = await prisma.player.findUnique({ where: { tokenHash: sha256(token) } });
  return player && player.quizId === quiz.id ? player : null;
}

async function rankOf(quizId: string, playerId: string) {
  const all = await prisma.player.findMany({
    where: { quizId },
    select: { id: true, score: true, finishedAt: true },
  });
  all.sort(comparePlayers);
  return { rank: all.findIndex((p) => p.id === playerId) + 1, playersCount: all.length };
}

/**
 * The player's current screen. Serving a question creates its Answer row (server
 * servedAt + this player's option order); refreshing returns the same row, so the
 * timer keeps running and the answer order stays the same.
 */
async function currentState(quiz: Quiz, player: Player): Promise<PlayState> {
  const total = player.questionOrder.length;
  if (player.currentIndex >= total) {
    return {
      state: "finished",
      score: player.score,
      correctCount: player.correctCount,
      total,
      ...(await rankOf(quiz.id, player.id)),
    };
  }
  const questionId = player.questionOrder[player.currentIndex]!;
  const question = await prisma.question.findUniqueOrThrow({
    where: { id: questionId },
    include: { options: { select: { id: true, text: true } } },
  });
  const answer = await prisma.answer.upsert({
    where: { playerId_questionId: { playerId: player.id, questionId } },
    update: {},
    create: { playerId: player.id, questionId, optionOrder: shuffle(question.options.map((o) => o.id)) },
  });
  const byId = new Map(question.options.map((o) => [o.id, o]));
  return {
    state: "question",
    index: player.currentIndex,
    total,
    score: player.score,
    question: {
      id: question.id,
      text: question.text,
      timeLimitSec: question.timeLimitSec,
      // Only id + text: correctness never leaves the server before answering.
      options: answer.optionOrder.flatMap((id) => {
        const o = byId.get(id);
        return o ? [{ id: o.id, text: o.text }] : [];
      }),
    },
    servedAt: answer.servedAt.toISOString(),
    serverNow: new Date().toISOString(),
  };
}

/** GET /api/play/:code: title and status for the join screen. */
playRouter.get("/:code", async (req, res) => {
  const quiz = await loadQuiz(req.params.code);
  const questionCount = await prisma.question.count({ where: { quizId: quiz.id } });
  res.json(out(publicQuizSchema, { title: quiz.title, questionCount, status: quiz.status }));
});

/** POST /api/play/:code/join: pick a nickname, get a random question order and a player cookie. */
playRouter.post("/:code/join", rateLimit({ name: "join", max: 20, windowMs: 60_000 }), async (req, res) => {
  const quiz = await loadQuiz(req.params.code);
  const existing = await findPlayer(req, quiz);
  if (existing) {
    res.json(out(joinResponseSchema, { player: pick(existing) }));
    return;
  }
  if (quiz.status !== "OPEN") throw new HttpError(403, "QUIZ_CLOSED", "This quiz is closed");
  const { nickname } = parse(joinBodySchema, req.body);

  const questions = await prisma.question.findMany({ where: { quizId: quiz.id }, select: { id: true } });
  const taken = new Set(
    (await prisma.player.findMany({ where: { quizId: quiz.id }, select: { nickname: true } })).map((p) =>
      p.nickname.toLowerCase(),
    ),
  );
  const token = randomBytes(32).toString("base64url");

  // Unique nickname: "Aline", then "Aline 2", "Aline 3"… (retry if two people race for the same one).
  let player: Player | null = null;
  for (let n = 1; !player && n < 500; n++) {
    const name = n === 1 ? nickname : `${nickname.slice(0, 17)} ${n}`;
    if (taken.has(name.toLowerCase())) continue;
    try {
      player = await prisma.player.create({
        data: {
          quizId: quiz.id,
          nickname: name,
          tokenHash: sha256(token),
          questionOrder: shuffle(questions.map((q) => q.id)),
        },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") taken.add(name.toLowerCase());
      else throw e;
    }
  }
  if (!player) throw new HttpError(409, "VALIDATION_FAILED", "Please choose a different nickname");

  res.cookie(playerCookie(quiz.code), token, cookieOptions(PLAYER_COOKIE_DAYS));
  res.status(201).json(out(joinResponseSchema, { player: pick(player) }));
});

const pick = (p: Player) => ({ nickname: p.nickname, score: p.score, currentIndex: p.currentIndex });

/** GET /api/play/:code/state: what this student should see right now. */
playRouter.get("/:code/state", async (req, res) => {
  const quiz = await loadQuiz(req.params.code);
  const player = await findPlayer(req, quiz);
  if (!player) {
    res.json(out(playStateSchema, { state: "not_joined" }));
    return;
  }
  res.json(out(playStateSchema, await currentState(quiz, player)));
});

/** POST /api/play/:code/answer: one answer per question; the server times and scores it. */
playRouter.post("/:code/answer", rateLimit({ name: "answer", max: 120, windowMs: 60_000 }), async (req, res) => {
  const quiz = await loadQuiz(req.params.code);
  const body = parse(answerBodySchema, req.body);
  const player = await findPlayer(req, quiz);
  if (!player) throw new HttpError(401, "NOT_JOINED", "Join the quiz first");
  if (quiz.status === "CLOSED") throw new HttpError(403, "QUIZ_CLOSED", "This quiz is closed");
  if (player.currentIndex >= player.questionOrder.length) {
    throw new HttpError(409, "ALREADY_ANSWERED", "You already finished this quiz");
  }
  const currentId = player.questionOrder[player.currentIndex];
  if (body.questionId !== currentId) {
    throw new HttpError(409, "WRONG_QUESTION", "That is not your current question");
  }

  const result = await prisma.$transaction(async (tx) => {
    const answer = await tx.answer.findUnique({
      where: { playerId_questionId: { playerId: player.id, questionId: currentId } },
      include: { question: { include: { options: true } } },
    });
    if (!answer) throw new HttpError(409, "WRONG_QUESTION", "Load the question before answering");
    if (answer.answeredAt) throw new HttpError(409, "ALREADY_ANSWERED", "You already answered this question");

    const options = answer.question.options;
    const chosen = body.optionId ? options.find((o) => o.id === body.optionId) : undefined;
    if (body.optionId && !chosen) throw new HttpError(400, "VALIDATION_FAILED", "That answer is not part of this question");

    const now = new Date();
    const elapsedMs = Math.max(0, now.getTime() - answer.servedAt.getTime());
    const limitMs = answer.question.timeLimitSec * 1000;
    const correct = !!chosen?.isCorrect && !isLate(elapsedMs, limitMs);
    const streak = correct ? player.streak + 1 : 0;
    const pts = points({ correct, elapsedMs, limitMs, streak });

    // Conditional write: if two requests race, only one can complete the answer.
    const done = await tx.answer.updateMany({
      where: { id: answer.id, answeredAt: null },
      data: { optionId: chosen?.id ?? null, answeredAt: now, elapsedMs, isCorrect: correct, points: pts },
    });
    if (done.count === 0) throw new HttpError(409, "ALREADY_ANSWERED", "You already answered this question");

    const finished = player.currentIndex + 1 >= player.questionOrder.length;
    const updated = await tx.player.update({
      where: { id: player.id },
      data: {
        score: { increment: pts },
        correctCount: { increment: correct ? 1 : 0 },
        streak,
        currentIndex: { increment: 1 },
        ...(finished && { finishedAt: now }),
      },
    });
    const correctOption = options.find((o) => o.isCorrect)!;
    return { correct, points: pts, correctOptionId: correctOption.id, score: updated.score, streak, finished };
  });

  res.json(out(answerResponseSchema, result));
});

/** GET /api/play/:code/leaderboard: top 10 + totals, for the projector and final screen. */
playRouter.get("/:code/leaderboard", async (req, res) => {
  const quiz = await loadQuiz(req.params.code);
  const [players, questionCount] = await Promise.all([
    prisma.player.findMany({
      where: { quizId: quiz.id },
      select: { nickname: true, score: true, currentIndex: true, finishedAt: true },
    }),
    prisma.question.count({ where: { quizId: quiz.id } }),
  ]);
  players.sort(comparePlayers);
  res.json(
    out(leaderboardResponseSchema, {
      status: quiz.status,
      total: players.length,
      finishedCount: players.filter((p) => p.finishedAt).length,
      questionCount,
      players: players.slice(0, 10).map((p) => ({
        nickname: p.nickname,
        score: p.score,
        progress: Math.min(p.currentIndex, questionCount),
        finished: !!p.finishedAt,
      })),
    }),
  );
});
