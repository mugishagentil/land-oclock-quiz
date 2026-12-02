import { Prisma, type PrismaClient } from "@prisma/client";
import { createQuizBodySchema, generateQuizCode, type CreateQuizBody, type User } from "@loc/shared";
import { HttpError } from "./errors.js";
import { prisma as defaultPrisma } from "./prisma.js";

/** Validates the body with the shared schema, picks a free code, and saves the quiz in one write. */
export async function createQuiz(ownerId: string, input: CreateQuizBody, db: PrismaClient = defaultPrisma) {
  const body = createQuizBodySchema.parse(input);
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      return await db.quiz.create({
        data: {
          code: generateQuizCode(),
          title: body.title,
          ownerId,
          questions: {
            create: body.questions.map((q, position) => ({
              position,
              text: q.text,
              timeLimitSec: q.timeLimitSec,
              options: {
                create: q.options.map((text, i) => ({ position: i, text, isCorrect: i === q.correctIndex })),
              },
            })),
          },
        },
        select: { id: true, code: true },
      });
    } catch (e) {
      // Code collision (unique constraint on Quiz.code): try another code.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue;
      throw e;
    }
  }
  throw new Error("Could not find a free quiz code");
}

/** Loads a quiz the user may manage (owner, or any quiz for ADMIN), or throws 404. */
export async function findOwnedQuiz(user: User, id: string) {
  const quiz = await defaultPrisma.quiz.findUnique({ where: { id } });
  if (!quiz || (quiz.ownerId !== user.id && user.role !== "ADMIN")) {
    throw new HttpError(404, "QUIZ_NOT_FOUND", "Quiz not found");
  }
  return quiz;
}
