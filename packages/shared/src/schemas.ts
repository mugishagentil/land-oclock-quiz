/**
 * THE API CONTRACT.
 * Every request body and response body of /api is described here, and both
 * apps/web and apps/api import these schemas. Change a shape here first, in
 * its own small PR, then update both sides (see FULLSTACK_PLAN.md §5).
 */
import { z } from "zod";
import { LIMITS, QUIZ_CODE_RE } from "./constants.js";

const id = z.string().min(1);
const isoDate = z.string().datetime({ offset: true });
const int = z.number().int();
const nonNegInt = int.min(0);

/* ---------- common ---------- */

export const quizCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(QUIZ_CODE_RE, "Quiz codes are 6 letters/numbers");

export const errorCodeSchema = z.enum([
  "VALIDATION_FAILED",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "QUIZ_NOT_FOUND",
  "QUIZ_CLOSED",
  "NOT_JOINED",
  "ALREADY_ANSWERED",
  "WRONG_QUESTION",
  "RATE_LIMITED",
  "INTERNAL",
]);

export const apiErrorSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
    details: z.unknown().optional(),
  }),
});

export const healthResponseSchema = z.object({
  ok: z.boolean(),
  service: z.string(),
  time: isoDate,
  db: z.enum(["up", "down", "skipped"]),
});

/* ---------- auth & users ---------- */

export const roleSchema = z.enum(["ADMIN", "TRAINER"]);

export const userSchema = z.object({
  id,
  email: z.string().email(),
  name: z.string(),
  role: roleSchema,
});

export const loginBodySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
});

export const authResponseSchema = z.object({ user: userSchema });

export const createUserBodySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: z.string().trim().min(1).max(80),
  password: z.string().min(LIMITS.passwordMin).max(200),
  role: roleSchema.default("TRAINER"),
});

/* ---------- quizzes (trainer) ---------- */

export const quizStatusSchema = z.enum(["DRAFT", "OPEN", "CLOSED"]);

export const newQuestionSchema = z
  .object({
    text: z.string().trim().min(1).max(LIMITS.questionMax),
    options: z
      .array(z.string().trim().min(1).max(LIMITS.answerMax))
      .min(LIMITS.minAnswers)
      .max(LIMITS.maxAnswers),
    correctIndex: nonNegInt,
    timeLimitSec: int.min(LIMITS.timeMinSec).max(LIMITS.timeMaxSec).default(LIMITS.defaultTimeSec),
  })
  .refine((q) => q.correctIndex < q.options.length, {
    message: "correctIndex must point to one of the options",
    path: ["correctIndex"],
  });

export const createQuizBodySchema = z.object({
  title: z.string().trim().min(1).max(LIMITS.titleMax),
  questions: z.array(newQuestionSchema).min(1).max(LIMITS.maxQuestions),
});

export const createQuizResponseSchema = z.object({ id, code: z.string() });

export const quizSummarySchema = z.object({
  id,
  code: z.string(),
  title: z.string(),
  status: quizStatusSchema,
  questionCount: nonNegInt,
  playerCount: nonNegInt,
  createdAt: isoDate,
});

export const quizListResponseSchema = z.array(quizSummarySchema);

/** Trainer view: includes isCorrect. Never returned by /play routes. */
export const quizDetailSchema = z.object({
  id,
  code: z.string(),
  title: z.string(),
  status: quizStatusSchema,
  createdAt: isoDate,
  closedAt: isoDate.nullable(),
  questions: z.array(
    z.object({
      id,
      position: nonNegInt,
      text: z.string(),
      timeLimitSec: int,
      options: z.array(z.object({ id, position: nonNegInt, text: z.string(), isCorrect: z.boolean() })),
    }),
  ),
});

export const updateQuizBodySchema = z
  .object({
    title: z.string().trim().min(1).max(LIMITS.titleMax).optional(),
    status: z.enum(["OPEN", "CLOSED"]).optional(),
  })
  .refine((b) => b.title !== undefined || b.status !== undefined, {
    message: "Send a title or a status",
  });

export const quizResultsSchema = z.object({
  players: z.array(
    z.object({
      rank: int.min(1),
      nickname: z.string(),
      score: nonNegInt,
      correctCount: nonNegInt,
      finishedAt: isoDate.nullable(),
      answers: z.array(
        z.object({
          questionId: id,
          optionText: z.string().nullable(),
          isCorrect: z.boolean(),
          elapsedMs: nonNegInt.nullable(),
          points: nonNegInt,
        }),
      ),
    }),
  ),
  questions: z.array(
    z.object({
      id,
      position: nonNegInt,
      text: z.string(),
      answeredCount: nonNegInt,
      correctCount: nonNegInt,
      avgElapsedMs: nonNegInt.nullable(),
    }),
  ),
});

/* ---------- play (public, students) ---------- */

export const publicQuizSchema = z.object({
  title: z.string(),
  questionCount: nonNegInt,
  status: quizStatusSchema,
});

export const joinBodySchema = z.object({
  nickname: z
    .string()
    .trim()
    .transform((s) => s.replace(/\s+/g, " "))
    .pipe(z.string().min(1).max(LIMITS.nicknameMax)),
});

export const joinResponseSchema = z.object({
  player: z.object({ nickname: z.string(), score: nonNegInt, currentIndex: nonNegInt }),
});

/**
 * A question as a student sees it. `.strict()` makes the contract tests fail
 * if anything extra (like isCorrect) ever leaks into this payload.
 */
export const playQuestionSchema = z
  .object({
    id,
    text: z.string(),
    timeLimitSec: int,
    options: z
      .array(z.object({ id, text: z.string() }).strict())
      .min(LIMITS.minAnswers)
      .max(LIMITS.maxAnswers),
  })
  .strict();

export const playStateSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("not_joined") }),
  z.object({
    state: z.literal("question"),
    index: nonNegInt,
    total: int.min(1),
    score: nonNegInt,
    question: playQuestionSchema,
    servedAt: isoDate,
    serverNow: isoDate,
  }),
  z.object({
    state: z.literal("finished"),
    score: nonNegInt,
    correctCount: nonNegInt,
    total: int.min(1),
    rank: int.min(1),
    playersCount: int.min(1),
  }),
]);

export const answerBodySchema = z.object({
  questionId: id,
  optionId: id.nullable(),
});

export const answerResponseSchema = z.object({
  correct: z.boolean(),
  points: nonNegInt,
  correctOptionId: id,
  score: nonNegInt,
  streak: nonNegInt,
  finished: z.boolean(),
});

export const leaderboardResponseSchema = z.object({
  status: quizStatusSchema,
  total: nonNegInt,
  finishedCount: nonNegInt,
  questionCount: nonNegInt,
  players: z.array(
    z.object({
      nickname: z.string(),
      score: nonNegInt,
      progress: nonNegInt,
      finished: z.boolean(),
    }),
  ),
});
