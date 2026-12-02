import { createHash, randomBytes } from "node:crypto";
import { Router, type Request } from "express";
import { Prisma, type Player, type Quiz } from "@prisma/client";
import {
  answerBodySchema,
  answerResponseSchema,
  comparePlayers,
  effectiveStatus,
  isLate,
  isScheduled,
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

type ScoreFields = Pick<Player, "score" | "pendingPoints" | "pendingRevealAt" | "finishedAt">;

/** Is this player's last answer still hidden (timer running)? */
const isHidden = (p: Pick<Player, "pendingRevealAt">, now: Date) => !!p.pendingRevealAt && p.pendingRevealAt > now;

/**
 * What everyone else may see: points for an answer only count after its timer ends, so the
 * projector scoreboard can't give away whether someone was right.
 */
function visible(p: ScoreFields, now: Date) {
  const hidden = isHidden(p, now);
  return {
    score: hidden ? p.score - p.pendingPoints : p.score,
    finishedAt: p.finishedAt && p.finishedAt <= now ? p.finishedAt : null,
  };
}

async function rankOf(quizId: string, playerId: string, now = new Date()) {
  const all = (
    await prisma.player.findMany({
      where: { quizId },
      select: { id: true, score: true, pendingPoints: true, pendingRevealAt: true, finishedAt: true },
    })
  ).map((p) => ({ id: p.id, ...visible(p, now) }));
  all.sort(comparePlayers);
  return { rank: all.findIndex((p) => p.id === playerId) + 1, playersCount: all.length };
}

/** End of this player's whole-quiz time, when the quiz has a total time limit. */
const deadlineOf = (quiz: Quiz, player: Pick<Player, "joinedAt">) =>
  quiz.totalTimeLimitSec ? new Date(player.joinedAt.getTime() + quiz.totalTimeLimitSec * 1000) : null;

/**
 * The whole-quiz time ran out: the questions not answered yet are saved as unanswered
 * (0 points) and the player is finished at the deadline. Waits while an answer's result is
 * still hidden, so a locked-in answer is always revealed fairly.
 */
async function finishOnTimeUp(quiz: Quiz, player: Player, now: Date): Promise<Player> {
  const endsAt = deadlineOf(quiz, player);
  const total = player.questionOrder.length;
  if (!endsAt || now < endsAt || player.currentIndex >= total || isHidden(player, now)) return player;
  const from = player.currentIndex + (player.pendingQuestionId ? 1 : 0);
  const remaining = player.questionOrder.slice(from);
  await prisma.$transaction(async (tx) => {
    // Conditional write: only one request finishes the player.
    const done = await tx.player.updateMany({
      where: { id: player.id, currentIndex: player.currentIndex, finishedAt: player.finishedAt },
      data: { currentIndex: total, pendingQuestionId: null, pendingRevealAt: null, pendingPoints: 0, streak: 0, finishedAt: endsAt },
    });
    if (done.count === 0) return;
    await tx.answer.createMany({
      data: remaining.map((questionId) => ({ playerId: player.id, questionId, optionOrder: [], servedAt: endsAt })),
      skipDuplicates: true,
    });
    await tx.answer.updateMany({
      where: { playerId: player.id, questionId: { in: remaining }, answeredAt: null },
      data: { answeredAt: endsAt, optionId: null, isCorrect: false, points: 0 },
    });
  });
  return prisma.player.findUniqueOrThrow({ where: { id: player.id } });
}

/** A question as this student sees it: their shuffled option order, no correctness. */
async function playQuestion(playerId: string, questionId: string) {
  const question = await prisma.question.findUniqueOrThrow({
    where: { id: questionId },
    include: { options: { select: { id: true, text: true, isCorrect: true } } },
  });
  const answer = await prisma.answer.upsert({
    where: { playerId_questionId: { playerId, questionId } },
    update: {},
    create: { playerId, questionId, optionOrder: shuffle(question.options.map((o) => o.id)) },
  });
  const byId = new Map(question.options.map((o) => [o.id, o]));
  return {
    question,
    answer,
    dto: {
      id: question.id,
      text: question.text,
      timeLimitSec: question.timeLimitSec,
      options: answer.optionOrder.flatMap((id) => {
        const o = byId.get(id);
        return o ? [{ id: o.id, text: o.text }] : [];
      }),
    },
  };
}

/**
 * The player's current screen:
 *  - question  → not answered yet (serving it creates the Answer row with servedAt + option order;
 *                a refresh returns the same row, so the timer keeps running)
 *  - waiting   → answered, timer still running: nothing about correctness yet
 *  - reveal    → timer over: result, until the student moves on with POST /next
 *  - finished  → all questions done
 */
async function currentState(quiz: Quiz, current: Player): Promise<PlayState> {
  const now = new Date();
  const player = await finishOnTimeUp(quiz, current, now);
  const total = player.questionOrder.length;
  const endsAt = deadlineOf(quiz, player);
  const endsAtIso = endsAt ? endsAt.toISOString() : null;

  if (player.pendingQuestionId && player.pendingRevealAt) {
    const { question, answer, dto } = await playQuestion(player.id, player.pendingQuestionId);
    if (now < player.pendingRevealAt) {
      return {
        state: "waiting",
        index: player.currentIndex,
        total,
        score: visible(player, now).score,
        question: dto,
        pickedOptionId: answer.optionId,
        revealAt: player.pendingRevealAt.toISOString(),
        serverNow: now.toISOString(),
        endsAt: endsAtIso,
      };
    }
    return {
      state: "reveal",
      index: player.currentIndex,
      total,
      question: dto,
      pickedOptionId: answer.optionId,
      correctOptionId: question.options.find((o) => o.isCorrect)!.id,
      correct: answer.isCorrect,
      points: answer.points,
      score: player.score,
      streak: player.streak,
      last: player.currentIndex + 1 >= total || (!!endsAt && now >= endsAt),
      revealSec: quiz.revealSec,
    };
  }

  if (player.currentIndex >= total) {
    return {
      state: "finished",
      score: player.score,
      correctCount: player.correctCount,
      total,
      ...(await rankOf(quiz.id, player.id, now)),
      timeUp: !!endsAt && !!player.finishedAt && player.finishedAt.getTime() === endsAt.getTime(),
    };
  }

  const { answer, dto } = await playQuestion(player.id, player.questionOrder[player.currentIndex]!);
  return {
    state: "question",
    index: player.currentIndex,
    total,
    score: visible(player, now).score,
    question: dto,
    servedAt: answer.servedAt.toISOString(),
    serverNow: now.toISOString(),
    endsAt: endsAtIso,
  };
}

/** GET /api/play/:code: title and status for the join screen. */
playRouter.get("/:code", async (req, res) => {
  const quiz = await loadQuiz(req.params.code);
  const questionCount = await prisma.question.count({ where: { quizId: quiz.id } });
  const now = new Date();
  res.json(
    out(publicQuizSchema, {
      title: quiz.title,
      questionCount,
      status: effectiveStatus(quiz, now),
      opensAt: quiz.opensAt?.toISOString() ?? null,
      closesAt: quiz.closesAt?.toISOString() ?? null,
      totalTimeLimitSec: quiz.totalTimeLimitSec,
      serverNow: now.toISOString(),
    }),
  );
});

/** POST /api/play/:code/join: pick a nickname, get a random question order and a player cookie. */
playRouter.post("/:code/join", rateLimit({ name: "join", max: 20, windowMs: 60_000 }), async (req, res) => {
  const quiz = await loadQuiz(req.params.code);
  const existing = await findPlayer(req, quiz);
  if (existing) {
    res.json(out(joinResponseSchema, { player: pick(existing) }));
    return;
  }
  if (effectiveStatus(quiz) !== "OPEN") throw new HttpError(403, "QUIZ_CLOSED", "This quiz is closed");
  if (isScheduled(quiz)) throw new HttpError(403, "QUIZ_NOT_OPEN_YET", "This quiz hasn't started yet");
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
  if (effectiveStatus(quiz) === "CLOSED") throw new HttpError(403, "QUIZ_CLOSED", "This quiz is closed");
  const endsAt = deadlineOf(quiz, player);
  if (endsAt && new Date() >= endsAt) throw new HttpError(403, "TIME_UP", "Your time for this quiz is up");
  if (player.pendingQuestionId) throw new HttpError(409, "ALREADY_ANSWERED", "You already answered this question");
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

    // Points are earned now (tap time), but shown only when the timer ends.
    const revealAt = new Date(Math.max(answer.servedAt.getTime() + limitMs, now.getTime()));
    const last = player.currentIndex + 1 >= player.questionOrder.length;
    await tx.player.update({
      where: { id: player.id },
      data: {
        score: { increment: pts },
        correctCount: { increment: correct ? 1 : 0 },
        streak,
        pendingQuestionId: currentId,
        pendingRevealAt: revealAt,
        pendingPoints: pts,
        ...(last && { finishedAt: revealAt }),
      },
    });
    return { revealAt };
  });

  res.json(
    out(answerResponseSchema, {
      locked: true,
      revealAt: result.revealAt.toISOString(),
      serverNow: new Date().toISOString(),
    }),
  );
});

/** POST /api/play/:code/next: after the reveal, move on to the next question (or the final screen). */
playRouter.post("/:code/next", rateLimit({ name: "next", max: 120, windowMs: 60_000 }), async (req, res) => {
  const quiz = await loadQuiz(req.params.code);
  const player = await findPlayer(req, quiz);
  if (!player) throw new HttpError(401, "NOT_JOINED", "Join the quiz first");
  if (!player.pendingQuestionId || !player.pendingRevealAt) {
    throw new HttpError(409, "NOTHING_PENDING", "Answer the current question first");
  }
  if (new Date() < player.pendingRevealAt) throw new HttpError(409, "NOT_YET", "Wait for the timer to end");

  // Conditional write: a double tap moves on only once.
  await prisma.player.updateMany({
    where: { id: player.id, pendingQuestionId: player.pendingQuestionId },
    data: { currentIndex: { increment: 1 }, pendingQuestionId: null, pendingRevealAt: null, pendingPoints: 0 },
  });
  const fresh = await prisma.player.findUniqueOrThrow({ where: { id: player.id } });
  res.json(out(playStateSchema, await currentState(quiz, fresh)));
});

/** GET /api/play/:code/leaderboard: top 10 + totals, for the projector and final screen. */
playRouter.get("/:code/leaderboard", async (req, res) => {
  const quiz = await loadQuiz(req.params.code);
  const now = new Date();
  const [rows, questionCount] = await Promise.all([
    prisma.player.findMany({
      where: { quizId: quiz.id },
      select: {
        nickname: true,
        score: true,
        currentIndex: true,
        finishedAt: true,
        pendingPoints: true,
        pendingRevealAt: true,
        pendingQuestionId: true,
      },
    }),
    prisma.question.count({ where: { quizId: quiz.id } }),
  ]);
  const players = rows.map((p) => ({
    nickname: p.nickname,
    ...visible(p, now),
    // a revealed-but-not-yet-moved-on answer counts as progress
    currentIndex: p.currentIndex + (p.pendingQuestionId && !isHidden(p, now) ? 1 : 0),
  }));
  players.sort(comparePlayers);
  res.json(
    out(leaderboardResponseSchema, {
      status: effectiveStatus(quiz, now),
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
