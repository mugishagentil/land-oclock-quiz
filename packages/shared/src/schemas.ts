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
  "NOT_YET",
  "NOTHING_PENDING",
  "WRONG_QUESTION",
  "RATE_LIMITED",
  "INTERNAL",
  "EMAIL_NOT_VERIFIED",
  "ACCOUNT_SUSPENDED",
  "ACCOUNT_PENDING",
  "SIGNUPS_CLOSED",
  "QUIZ_HAS_PLAYERS",
  "QUIZ_NOT_OPEN_YET",
  "TOKEN_INVALID",
  "TIME_UP",
  "LIMIT_REACHED",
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

/** TRAINER is shown as "Creator" in the app: anyone who signs up gets it. */
export const roleSchema = z.enum(["ADMIN", "TRAINER"]);
export const userStatusSchema = z.enum(["ACTIVE", "PENDING", "SUSPENDED"]);

const emailField = z.string().trim().toLowerCase().email("Enter a valid email address").max(200);
const newPasswordField = z
  .string()
  .min(LIMITS.passwordMin, `Use at least ${LIMITS.passwordMin} characters`)
  .max(200);
const nameField = z.string().trim().min(1, "Enter your name").max(LIMITS.nameMax);
const tokenField = z.string().min(20).max(200);

export const userSchema = z.object({
  id,
  email: z.string().email(),
  name: z.string(),
  role: roleSchema,
  status: userStatusSchema,
  emailVerified: z.boolean(),
  hasPassword: z.boolean(),
  googleLinked: z.boolean(),
  avatarUrl: z.string().url().nullable(),
});

export const loginBodySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
});

export const authResponseSchema = z.object({ user: userSchema });

/** Public sign-up switches the login and sign-up pages need. */
export const authConfigSchema = z.object({
  googleClientId: z.string().nullable(),
  googleEnabled: z.boolean(),
  signupsEnabled: z.boolean(),
  /** Timer for new questions in the builder (admin setting). */
  defaultTimeLimitSec: int,
});

export const signupBodySchema = z.object({
  name: nameField,
  email: emailField,
  password: newPasswordField,
  /** Honeypot: hidden from people, so it must stay empty. */
  website: z.string().max(200).optional(),
});

/** `user` is null when the account waits for admin approval (no session yet). */
export const signupResponseSchema = z.object({ user: userSchema.nullable(), pending: z.boolean() });

/** The ID token from Google's "Sign in with Google" button. */
export const googleBodySchema = z.object({ credential: z.string().min(20).max(8000) });

export const tokenBodySchema = z.object({ token: tokenField });
export const forgotPasswordBodySchema = z.object({ email: emailField });
export const resetPasswordBodySchema = z.object({ token: tokenField, newPassword: newPasswordField });

/** currentPassword can be left out only by accounts that have no password yet (Google-only). */
export const changePasswordBodySchema = z
  .object({
    currentPassword: z.string().min(1).max(200).optional(),
    newPassword: newPasswordField,
  })
  .refine((b) => b.currentPassword !== b.newPassword, {
    message: "The new password must be different",
    path: ["newPassword"],
  });

export const updateMeBodySchema = z.object({ name: nameField });

export const createUserBodySchema = z.object({
  email: emailField,
  name: nameField,
  /** Leave out to email the person a link to choose their own password. */
  password: newPasswordField.optional(),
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

const timeLimitField = int.min(LIMITS.timeMinSec).max(LIMITS.timeMaxSec);
const revealSecField = int.min(0).max(LIMITS.revealSecMax);
const totalTimeField = int.min(LIMITS.totalTimeMinMin * 60).max(LIMITS.totalTimeMaxMin * 60);

export const createQuizBodySchema = z.object({
  title: z.string().trim().min(1).max(LIMITS.titleMax),
  questions: z.array(newQuestionSchema).min(1).max(LIMITS.maxQuestions),
  /** DRAFT keeps it hidden from players; OPEN publishes it (needs a confirmed email). */
  status: z.enum(["DRAFT", "OPEN"]).default("OPEN"),
  defaultTimeLimitSec: timeLimitField.optional(),
});

/**
 * A question in an unfinished draft: anything may still be empty. The builder drops empty
 * answer boxes before saving; correctIndex -1 = no correct answer picked yet.
 */
export const draftQuestionSchema = z.object({
  text: z.string().trim().max(LIMITS.questionMax),
  options: z.array(z.string().trim().min(1).max(LIMITS.answerMax)).max(LIMITS.maxAnswers),
  correctIndex: int.min(-1).max(LIMITS.maxAnswers - 1),
  timeLimitSec: timeLimitField.default(LIMITS.defaultTimeSec),
});

/** Save a draft (POST /quizzes/draft) or replace a quiz's questions (PUT /quizzes/:id/content). */
export const quizContentBodySchema = z.object({
  title: z.string().trim().max(LIMITS.titleMax),
  questions: z.array(draftQuestionSchema).max(LIMITS.maxQuestions),
  defaultTimeLimitSec: timeLimitField.optional(),
});

export const createQuizResponseSchema = z.object({ id, code: z.string() });

/** `status` is the effective one: an OPEN quiz past its closesAt is reported as CLOSED. */
export const quizSummarySchema = z.object({
  id,
  code: z.string(),
  title: z.string(),
  status: quizStatusSchema,
  questionCount: nonNegInt,
  playerCount: nonNegInt,
  createdAt: isoDate,
  archivedAt: isoDate.nullable(),
  opensAt: isoDate.nullable(),
  closesAt: isoDate.nullable(),
});

const quizSettingsShape = {
  defaultTimeLimitSec: int,
  revealSec: int,
  opensAt: isoDate.nullable(),
  closesAt: isoDate.nullable(),
  totalTimeLimitSec: int.nullable(),
};

export const quizListResponseSchema = z.array(quizSummarySchema);

/** Trainer view: includes isCorrect. Never returned by /play routes. */
export const quizDetailSchema = z.object({
  id,
  code: z.string(),
  title: z.string(),
  status: quizStatusSchema,
  createdAt: isoDate,
  closedAt: isoDate.nullable(),
  archivedAt: isoDate.nullable(),
  publishedAt: isoDate.nullable(),
  playerCount: nonNegInt,
  /** Questions can only change while nobody has played. */
  editable: z.boolean(),
  owner: z.object({ id, name: z.string(), email: z.string() }),
  ...quizSettingsShape,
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
    /** true = archive (hidden + closed, data kept), false = restore */
    archived: z.boolean().optional(),
    defaultTimeLimitSec: timeLimitField.optional(),
    /** Sets every question's timer at once (only while nobody has played). */
    applyTimeLimitSec: timeLimitField.optional(),
    revealSec: revealSecField.optional(),
    opensAt: isoDate.nullable().optional(),
    closesAt: isoDate.nullable().optional(),
    totalTimeLimitSec: totalTimeField.nullable().optional(),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), { message: "Nothing to change" });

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
  /** Effective status (CLOSED once closesAt has passed). */
  status: quizStatusSchema,
  opensAt: isoDate.nullable(),
  closesAt: isoDate.nullable(),
  totalTimeLimitSec: int.nullable(),
  serverNow: isoDate,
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
    /** End of this player's whole-quiz time, when the quiz has a total time limit. */
    endsAt: isoDate.nullable(),
  }),
  /** Answered, but the timer is still running: no correctness or points yet. */
  z
    .object({
      state: z.literal("waiting"),
      index: nonNegInt,
      total: int.min(1),
      score: nonNegInt,
      question: playQuestionSchema,
      pickedOptionId: id.nullable(),
      revealAt: isoDate,
      serverNow: isoDate,
      endsAt: isoDate.nullable(),
    })
    .strict(),
  /** The timer has ended: show the result, then POST /next. */
  z.object({
    state: z.literal("reveal"),
    index: nonNegInt,
    total: int.min(1),
    question: playQuestionSchema,
    pickedOptionId: id.nullable(),
    correctOptionId: id,
    correct: z.boolean(),
    points: nonNegInt,
    score: nonNegInt,
    streak: nonNegInt,
    last: z.boolean(),
    /** Seconds before moving on by itself; 0 = wait for Next. */
    revealSec: int.min(0),
  }),
  z.object({
    state: z.literal("finished"),
    score: nonNegInt,
    correctCount: nonNegInt,
    total: int.min(1),
    rank: int.min(1),
    playersCount: int.min(1),
    /** The whole-quiz time ran out before the last question. */
    timeUp: z.boolean(),
  }),
]);

export const answerBodySchema = z.object({
  questionId: id,
  optionId: id.nullable(),
});

/**
 * The answer is saved and timed, but its result stays hidden until the timer ends
 * (revealAt). `.strict()` makes the contract tests fail if correctness ever leaks here.
 */
export const answerResponseSchema = z
  .object({
    locked: z.literal(true),
    revealAt: isoDate,
    serverNow: isoDate,
  })
  .strict();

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

/* ---------- admin console ---------- */

const page = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), total: nonNegInt, page: int.min(1), pageSize: int.min(1) });

export const adminStatsSchema = z.object({
  users: z.object({
    total: nonNegInt,
    creators: nonNegInt,
    admins: nonNegInt,
    newThisWeek: nonNegInt,
    pending: nonNegInt,
    suspended: nonNegInt,
  }),
  quizzes: z.object({ total: nonNegInt, open: nonNegInt, draft: nonNegInt, closed: nonNegInt, archived: nonNegInt }),
  players: z.object({ total: nonNegInt, today: nonNegInt }),
  answers: z.object({ total: nonNegInt, today: nonNegInt }),
});

export const adminUserSchema = userSchema.extend({
  quizCount: nonNegInt,
  createdAt: isoDate,
  lastLoginAt: isoDate.nullable(),
});
export const adminUserListSchema = page(adminUserSchema);

export const activityEntrySchema = z.object({
  id,
  action: z.string(),
  actor: z.object({ id, name: z.string(), email: z.string() }).nullable(),
  targetType: z.string().nullable(),
  targetId: z.string().nullable(),
  meta: z.record(z.string(), z.unknown()).nullable(),
  createdAt: isoDate,
});
export const activityListSchema = page(activityEntrySchema);

export const adminUserDetailSchema = z.object({
  user: adminUserSchema,
  quizzes: z.array(quizSummarySchema),
  activity: z.array(activityEntrySchema),
});

export const adminUpdateUserBodySchema = z
  .object({
    status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
    role: roleSchema.optional(),
    emailVerified: z.literal(true).optional(),
    signOutEverywhere: z.literal(true).optional(),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), { message: "Nothing to change" });

export const adminQuizSchema = quizSummarySchema.extend({
  owner: z.object({ id, name: z.string(), email: z.string() }),
});
export const adminQuizListSchema = page(adminQuizSchema);

export const adminUpdateQuizBodySchema = z
  .object({
    status: z.enum(["OPEN", "CLOSED"]).optional(),
    archived: z.boolean().optional(),
    ownerId: id.optional(),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), { message: "Nothing to change" });

export const siteSettingsSchema = z.object({
  signupsEnabled: z.boolean(),
  requireApproval: z.boolean(),
  googleEnabled: z.boolean(),
  maxQuizzesPerCreator: int.min(1).max(1000),
  defaultTimeLimitSec: timeLimitField,
});
export const updateSiteSettingsBodySchema = siteSettingsSchema.partial();
