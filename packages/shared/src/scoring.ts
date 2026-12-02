import { ANSWER_GRACE_MS } from "./constants.js";

export const MAX_POINTS = 1000;
export const STREAK_STEP = 100;
export const STREAK_CAP = 500;

/**
 * Kahoot-style points. A correct answer earns 500–1000 depending on speed,
 * plus +100 for each correct answer in a row before it (capped at +500).
 * `streak` is the streak INCLUDING this answer (first correct answer = 1).
 */
export function points(opts: { correct: boolean; elapsedMs: number; limitMs: number; streak: number }): number {
  const { correct, elapsedMs, limitMs, streak } = opts;
  if (!correct || limitMs <= 0) return 0;
  if (elapsedMs > limitMs + ANSWER_GRACE_MS) return 0;
  const t = Math.min(Math.max(elapsedMs, 0), limitMs) / limitMs;
  const base = Math.round(MAX_POINTS * (1 - t / 2));
  const bonus = Math.min(Math.max(streak - 1, 0) * STREAK_STEP, STREAK_CAP);
  return base + bonus;
}

/** True when an answer arrived too late to count. */
export function isLate(elapsedMs: number, limitMs: number): boolean {
  return elapsedMs > limitMs + ANSWER_GRACE_MS;
}

/** Leaderboard order: highest score first; ties go to whoever finished first. */
export function comparePlayers(
  a: { score: number; finishedAt?: string | Date | null },
  b: { score: number; finishedAt?: string | Date | null },
): number {
  if (b.score !== a.score) return b.score - a.score;
  const fa = a.finishedAt ? new Date(a.finishedAt).getTime() : Infinity;
  const fb = b.finishedAt ? new Date(b.finishedAt).getTime() : Infinity;
  return fa === fb ? 0 : fa < fb ? -1 : 1;
}
