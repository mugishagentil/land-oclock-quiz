/** Limits shared by the CSV parser, the Zod schemas and the UI. */
export const LIMITS = {
  titleMax: 80,
  questionMax: 200,
  answerMax: 100,
  minAnswers: 2,
  maxAnswers: 4,
  timeMinSec: 5,
  timeMaxSec: 120,
  defaultTimeSec: 20,
  nicknameMax: 20,
  maxQuestions: 200,
  csvMaxBytes: 1_000_000,
  passwordMin: 8,
  nameMax: 80,
  revealSecMax: 10,
  totalTimeMinMin: 1,
  totalTimeMaxMin: 180,
  quizzesPerCreator: 50,
} as const;

/** Question-timer choices in the quiz builder (seconds). */
export const TIMER_CHOICES = [5, 10, 15, 20, 30, 45, 60, 90, 120] as const;
/** Result-screen choices (seconds); 0 = wait for the student to tap Next. */
export const REVEAL_CHOICES = [3, 5, 10, 0] as const;

/** Lifetimes of emailed links. */
export const TOKEN_TTL = {
  verifyEmailHours: 24,
  resetPasswordHours: 1,
  inviteHours: 24 * 7,
} as const;

/** Quiz codes: 6 characters, no look-alikes (no O/0, I/1). */
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 6;
export const QUIZ_CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;

/** Answers arriving up to this long after the time limit still count (network lag). */
export const ANSWER_GRACE_MS = 1500;

/** How often the host screen and final screen refresh the leaderboard. */
export const LEADERBOARD_POLL_MS = 2000;

/** Answer tile order: shape + colour always travel together. */
export const TILE_SHAPES = ["triangle", "diamond", "circle", "square"] as const;
export type TileShape = (typeof TILE_SHAPES)[number];
