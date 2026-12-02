import { Prisma, type PrismaClient, type Quiz } from "@prisma/client";
import {
  createQuizBodySchema,
  effectiveStatus,
  generateQuizCode,
  newQuestionSchema,
  quizContentBodySchema,
  type CreateQuizBody,
  type QuizContentBody,
  type QuizSummary,
  type User,
} from "@loc/shared";
import { HttpError } from "./errors.js";
import { prisma as defaultPrisma } from "./prisma.js";
import { getSettings } from "./settings.js";

type QuestionInput = { text: string; options: string[]; correctIndex: number; timeLimitSec: number };

/** Nested create for questions + options. correctIndex -1 (unfinished draft) marks nothing correct. */
const questionRows = (questions: QuestionInput[]) =>
  questions.map((q, position) => ({
    position,
    text: q.text,
    timeLimitSec: q.timeLimitSec,
    options: { create: q.options.map((text, i) => ({ position: i, text, isCorrect: i === q.correctIndex })) },
  }));

/** Saves a new quiz with a free code (retries on the rare code collision). */
async function insertQuiz(db: PrismaClient, data: Omit<Prisma.QuizUncheckedCreateInput, "code">) {
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      return await db.quiz.create({ data: { ...data, code: generateQuizCode() }, select: { id: true, code: true } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue;
      throw e;
    }
  }
  throw new Error("Could not find a free quiz code");
}

/** A complete quiz (upload, or the seed). Validated with the shared schema. */
export async function createQuiz(ownerId: string, input: CreateQuizBody, db: PrismaClient = defaultPrisma) {
  const body = createQuizBodySchema.parse(input);
  const now = new Date();
  return insertQuiz(db, {
    title: body.title,
    ownerId,
    status: body.status,
    publishedAt: body.status === "OPEN" ? now : null,
    ...(body.defaultTimeLimitSec && { defaultTimeLimitSec: body.defaultTimeLimitSec }),
    questions: { create: questionRows(body.questions) },
  });
}

/** An unfinished draft from the builder: anything may still be empty. */
export async function createDraft(ownerId: string, input: QuizContentBody) {
  const body = quizContentBodySchema.parse(input);
  return insertQuiz(defaultPrisma, {
    title: body.title || "Untitled quiz",
    ownerId,
    status: "DRAFT",
    defaultTimeLimitSec: body.defaultTimeLimitSec ?? (await getSettings()).defaultTimeLimitSec,
    questions: { create: questionRows(body.questions) },
  });
}

/**
 * Replaces a quiz's title and questions. Only while nobody has played it: changing questions
 * after people answered would make their results point at questions that no longer exist.
 * The only rows removed are questions/options that no answer points to (the database's
 * Restrict rules refuse anything else).
 */
export async function replaceContent(quizId: string, input: QuizContentBody) {
  const body = quizContentBodySchema.parse(input);
  try {
    await defaultPrisma.$transaction(async (tx) => {
      if ((await tx.player.count({ where: { quizId } })) > 0) throw hasPlayers();
      await tx.option.deleteMany({ where: { question: { quizId } } });
      await tx.question.deleteMany({ where: { quizId } });
      await tx.quiz.update({
        where: { id: quizId },
        data: {
          title: body.title || "Untitled quiz",
          ...(body.defaultTimeLimitSec && { defaultTimeLimitSec: body.defaultTimeLimitSec }),
          questions: { create: questionRows(body.questions) },
        },
      });
    });
  } catch (e) {
    // Someone joined while saving: the Restrict rule refused to drop their answers.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2003") throw hasPlayers();
    throw e;
  }
}

const hasPlayers = () =>
  new HttpError(409, "QUIZ_HAS_PLAYERS", "People have already played this quiz, so its questions can't change. Duplicate it to make an editable copy.");

/** Problems that stop a quiz from being published, per question ("Question 3: …"). */
export async function publishProblems(quizId: string): Promise<string[]> {
  const quiz = await defaultPrisma.quiz.findUniqueOrThrow({
    where: { id: quizId },
    include: { questions: { orderBy: { position: "asc" }, include: { options: { orderBy: { position: "asc" } } } } },
  });
  const problems: string[] = [];
  if (!quiz.title.trim()) problems.push("Give the quiz a title");
  if (quiz.questions.length === 0) problems.push("Add at least one question");
  quiz.questions.forEach((q, i) => {
    const r = newQuestionSchema.safeParse({
      text: q.text,
      options: q.options.map((o) => o.text),
      correctIndex: q.options.findIndex((o) => o.isCorrect),
      timeLimitSec: q.timeLimitSec,
    });
    if (!r.success) problems.push(`Question ${i + 1}: ${describe(r.error.issues[0])}`);
  });
  return problems;
}

function describe(issue: { path: PropertyKey[]; code: string } | undefined) {
  const field = issue?.path[0];
  if (field === "text") return "the question is empty";
  if (field === "options") return "add at least 2 answers";
  if (field === "correctIndex") return "pick the correct answer";
  if (field === "timeLimitSec") return "the timer is out of range";
  return "check this question";
}

/** A new draft copy with a new code: questions and timers, no players or schedule. */
export async function duplicateQuiz(quizId: string, ownerId: string) {
  const q = await defaultPrisma.quiz.findUniqueOrThrow({
    where: { id: quizId },
    include: { questions: { orderBy: { position: "asc" }, include: { options: { orderBy: { position: "asc" } } } } },
  });
  return insertQuiz(defaultPrisma, {
    title: `${q.title} (copy)`.slice(0, 80),
    ownerId,
    status: "DRAFT",
    defaultTimeLimitSec: q.defaultTimeLimitSec,
    revealSec: q.revealSec,
    totalTimeLimitSec: q.totalTimeLimitSec,
    questions: {
      create: q.questions.map((qq) => ({
        position: qq.position,
        text: qq.text,
        timeLimitSec: qq.timeLimitSec,
        options: { create: qq.options.map((o) => ({ position: o.position, text: o.text, isCorrect: o.isCorrect })) },
      })),
    },
  });
}

/** Creators have a quiz limit (admin setting); archived quizzes don't count, admins have none. */
export async function assertCanCreate(user: User) {
  if (user.role === "ADMIN") return;
  const { maxQuizzesPerCreator } = await getSettings();
  const count = await defaultPrisma.quiz.count({ where: { ownerId: user.id, archivedAt: null } });
  if (count >= maxQuizzesPerCreator) {
    throw new HttpError(403, "LIMIT_REACHED", `You can have up to ${maxQuizzesPerCreator} quizzes. Archive one to make room.`);
  }
}

/** Loads a quiz the user may manage (owner, or any quiz for ADMIN), or throws 404. */
export async function findOwnedQuiz(user: User, id: string) {
  const quiz = await defaultPrisma.quiz.findUnique({ where: { id } });
  if (!quiz || (quiz.ownerId !== user.id && user.role !== "ADMIN")) {
    throw new HttpError(404, "QUIZ_NOT_FOUND", "Quiz not found");
  }
  return quiz;
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export function toSummary(q: Quiz & { _count: { questions: number; players: number } }, now = new Date()): QuizSummary {
  return {
    id: q.id,
    code: q.code,
    title: q.title,
    status: effectiveStatus(q, now),
    questionCount: q._count.questions,
    playerCount: q._count.players,
    createdAt: q.createdAt.toISOString(),
    archivedAt: iso(q.archivedAt),
    opensAt: iso(q.opensAt),
    closesAt: iso(q.closesAt),
  };
}

export const summaryInclude = { _count: { select: { questions: true, players: true } } } as const;
