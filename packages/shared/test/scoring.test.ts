import { describe, expect, it } from "vitest";
import {
  answerBodySchema,
  comparePlayers,
  generateQuizCode,
  playStateSchema,
  points,
  QUIZ_CODE_RE,
  shuffle,
} from "../src/index.js";

describe("points", () => {
  const limitMs = 20_000;
  it("gives 1000 for an instant answer and 500 at the buzzer", () => {
    expect(points({ correct: true, elapsedMs: 0, limitMs, streak: 1 })).toBe(1000);
    expect(points({ correct: true, elapsedMs: limitMs, limitMs, streak: 1 })).toBe(500);
  });
  it("gives 0 for wrong or late answers", () => {
    expect(points({ correct: false, elapsedMs: 100, limitMs, streak: 0 })).toBe(0);
    expect(points({ correct: true, elapsedMs: limitMs + 1501, limitMs, streak: 1 })).toBe(0);
  });
  it("still counts answers inside the 1.5 s grace", () => {
    expect(points({ correct: true, elapsedMs: limitMs + 1000, limitMs, streak: 1 })).toBe(500);
  });
  it("adds a streak bonus capped at +500", () => {
    expect(points({ correct: true, elapsedMs: 0, limitMs, streak: 2 })).toBe(1100);
    expect(points({ correct: true, elapsedMs: 0, limitMs, streak: 20 })).toBe(1500);
  });
});

describe("comparePlayers", () => {
  it("ranks by score, then earliest finish, unfinished last", () => {
    const list = [
      { n: "c", score: 900, finishedAt: null },
      { n: "a", score: 1200, finishedAt: "2026-01-01T10:00:05Z" },
      { n: "b", score: 900, finishedAt: "2026-01-01T10:00:01Z" },
    ].sort(comparePlayers);
    expect(list.map((p) => p.n)).toEqual(["a", "b", "c"]);
  });
});

describe("random helpers", () => {
  it("generates valid quiz codes", () => {
    for (let i = 0; i < 200; i++) expect(generateQuizCode()).toMatch(QUIZ_CODE_RE);
  });
  it("shuffle keeps every item and does not mutate", () => {
    const src = [1, 2, 3, 4, 5, 6, 7, 8];
    const out = shuffle(src);
    expect(out.slice().sort()).toEqual(src);
    expect(src).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
  it("shuffle produces different orders", () => {
    const seen = new Set(Array.from({ length: 50 }, () => shuffle([1, 2, 3, 4, 5]).join()));
    expect(seen.size).toBeGreaterThan(10);
  });
});

describe("contract guards", () => {
  const question = {
    state: "question",
    index: 0,
    total: 5,
    score: 0,
    servedAt: "2026-12-01T10:00:00.000Z",
    serverNow: "2026-12-01T10:00:00.100Z",
    endsAt: null,
    question: { id: "q1", text: "Q?", timeLimitSec: 20, options: [{ id: "o1", text: "A" }, { id: "o2", text: "B" }] },
  };
  it("accepts a clean play-state question", () => {
    expect(playStateSchema.safeParse(question).success).toBe(true);
  });
  it("rejects a play-state that leaks isCorrect", () => {
    const leaked = structuredClone(question) as any;
    leaked.question.options[0].isCorrect = true;
    expect(playStateSchema.safeParse(leaked).success).toBe(false);
  });
  it("allows a timed-out answer (optionId null)", () => {
    expect(answerBodySchema.safeParse({ questionId: "q1", optionId: null }).success).toBe(true);
  });
});
