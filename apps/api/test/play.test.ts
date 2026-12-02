import { beforeEach, describe, expect, it } from "vitest";
import { answerResponseSchema, leaderboardResponseSchema, playStateSchema, type PlayState } from "@loc/shared";
import { app, makeUser, prisma, QUESTIONS, request, resetDb, signedIn } from "./helpers.js";

let code: string;
let quizId: string;
type Agent = ReturnType<typeof request.agent>;

beforeEach(async () => {
  await resetDb();
  await makeUser("trainer@test.dev");
  const trainer = await signedIn("trainer@test.dev");
  const res = await trainer.post("/api/quizzes").send({ title: "Week 3", questions: QUESTIONS }).expect(201);
  code = res.body.code;
  quizId = res.body.id;
});

/** A student with their own cookie jar. */
async function student(nickname: string) {
  const agent = request.agent(app);
  const res = await agent.post(`/api/play/${code}/join`).send({ nickname });
  return { agent, res };
}

async function state(agent: Agent): Promise<PlayState> {
  return playStateSchema.parse((await agent.get(`/api/play/${code}/state`).expect(200)).body);
}

async function question(agent: Agent) {
  const s = await state(agent);
  if (s.state !== "question") throw new Error(`expected question, got ${s.state}`);
  return s;
}

/** Pretend the timer of `nickname`'s pending answer has run out. */
async function endTimer(nickname: string) {
  await prisma.player.updateMany({
    where: { nickname, pendingRevealAt: { not: null } },
    data: { pendingRevealAt: new Date(Date.now() - 1000) },
  });
  // keep the "finished at" time consistent with the reveal for last questions
  await prisma.player.updateMany({
    where: { nickname, finishedAt: { gt: new Date() } },
    data: { finishedAt: new Date(Date.now() - 1000) },
  });
}

/** Answer the current question; fails the test unless the server accepts it. */
async function answer(agent: Agent, pick: "right" | "wrong" | "none" = "right") {
  const s = await question(agent);
  const opt =
    pick === "none"
      ? null
      : (await prisma.option.findFirstOrThrow({ where: { questionId: s.question.id, isCorrect: pick === "right" } })).id;
  const res = await agent.post(`/api/play/${code}/answer`).send({ questionId: s.question.id, optionId: opt });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res;
}

/** Answer, let the timer end, move on. Returns the reveal state. */
async function playOne(agent: Agent, nickname: string, pick: "right" | "wrong" | "none" = "right") {
  await answer(agent, pick);
  await endTimer(nickname);
  const reveal = await state(agent);
  await agent.post(`/api/play/${code}/next`).expect(200);
  return reveal;
}

describe("play: joining", () => {
  it("shows the quiz to anyone with the code; unknown codes 404", async () => {
    const res = await request(app).get(`/api/play/${code}`).expect(200);
    expect(res.body).toMatchObject({ title: "Week 3", questionCount: 3, status: "OPEN", opensAt: null, closesAt: null, totalTimeLimitSec: null });
    await request(app).get(`/api/play/${code.toLowerCase()}`).expect(200);
    await request(app).get("/api/play/ZZZZZZ").expect(404);
    await request(app).get("/api/play/bad!").expect(404);
  });

  it("joins with a player cookie; a duplicate name becomes 'Name 2'", async () => {
    const a = await student("Aline");
    expect(a.res.status).toBe(201);
    expect(a.res.headers["set-cookie"]?.[0]).toMatch(new RegExp(`loc_p_${code}=.*HttpOnly`, "i"));
    const b = await student("aline");
    expect(b.res.body.player.nickname).toBe("aline 2");
    const again = await a.agent.post(`/api/play/${code}/join`).send({ nickname: "Other" }).expect(200);
    expect(again.body.player.nickname).toBe("Aline");
  });

  it("gives students different question orders", async () => {
    for (let i = 0; i < 12; i++) await student(`S${i}`);
    const players = await prisma.player.findMany({ select: { questionOrder: true } });
    expect(new Set(players.map((p) => p.questionOrder.join())).size).toBeGreaterThan(1);
  });
});

describe("play: timed reveal", () => {
  it("never sends isCorrect with a question, and keeps the same question + timer on refresh", async () => {
    const { agent } = await student("Aline");
    const raw = (await agent.get(`/api/play/${code}/state`)).body;
    expect(JSON.stringify(raw)).not.toMatch(/isCorrect/i);
    const s1 = await question(agent);
    const s2 = await question(agent);
    expect(s2.question).toEqual(s1.question);
    expect(s2.servedAt).toBe(s1.servedAt);
  });

  it("answering only locks in: no correctness or points in the reply", async () => {
    const { agent } = await student("Aline");
    const res = await answer(agent, "right");
    const body = answerResponseSchema.parse(res.body); // .strict(): fails if anything leaks
    expect(body.locked).toBe(true);
    expect(JSON.stringify(res.body)).not.toMatch(/correct|points|score/i);
  });

  it("is 'waiting' until the timer ends, then 'reveal'", async () => {
    const { agent } = await student("Aline");
    const q = await question(agent);
    await answer(agent, "right");

    const waiting = await state(agent);
    expect(waiting.state).toBe("waiting");
    expect(JSON.stringify(waiting)).not.toMatch(/correct|points/i);
    if (waiting.state === "waiting") {
      expect(waiting.question.id).toBe(q.question.id);
      expect(waiting.pickedOptionId).not.toBeNull();
      expect(waiting.score).toBe(0); // points stay hidden
    }

    await endTimer("Aline");
    const reveal = await state(agent);
    expect(reveal).toMatchObject({ state: "reveal", correct: true, last: false });
    if (reveal.state === "reveal") {
      expect(reveal.points).toBeGreaterThan(900); // fast tap = high points
      expect(reveal.correctOptionId).toBe(reveal.pickedOptionId);
    }
  });

  it("refuses 'next' before the timer ends, and 'answer' while one is pending", async () => {
    const { agent } = await student("Aline");
    const q = await question(agent);
    await answer(agent, "wrong");
    const early = await agent.post(`/api/play/${code}/next`);
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe("NOT_YET");
    const again = await agent.post(`/api/play/${code}/answer`).send({ questionId: q.question.id, optionId: null });
    expect(again.body.error.code).toBe("ALREADY_ANSWERED");
    const nothing = await (await student("Jean")).agent.post(`/api/play/${code}/next`);
    expect(nothing.body.error.code).toBe("NOTHING_PENDING");
  });

  it("points depend on tap time, not reveal time", async () => {
    const { agent } = await student("Aline");
    await answer(agent, "right");
    const saved = await prisma.answer.findFirstOrThrow({ where: { answeredAt: { not: null } } });
    expect(saved.elapsedMs).toBeLessThan(2000);
    // Waiting a long time before moving on doesn't change the points
    await endTimer("Aline");
    const reveal = await state(agent);
    if (reveal.state === "reveal") expect(reveal.points).toBe(saved.points);
  });

  it("a timeout (no answer) reveals with 0 points", async () => {
    const { agent } = await student("Aline");
    await answer(agent, "none");
    await endTimer("Aline");
    expect(await state(agent)).toMatchObject({ state: "reveal", correct: false, points: 0, pickedOptionId: null });
  });

  it("late answers are wrong even if the option is right", async () => {
    const { agent } = await student("Aline");
    await question(agent);
    await prisma.answer.updateMany({ data: { servedAt: new Date(Date.now() - 120_000) } });
    await answer(agent, "right");
    // already past the timer: reveal right away
    expect(await state(agent)).toMatchObject({ state: "reveal", correct: false, points: 0 });
  });

  it("scores a full run with a streak and finishes with a rank", async () => {
    const { agent } = await student("Aline");
    const r1 = await playOne(agent, "Aline");
    const r2 = await playOne(agent, "Aline");
    const r3 = await playOne(agent, "Aline");
    expect([r1, r2, r3].map((r) => r.state === "reveal" && r.streak)).toEqual([1, 2, 3]);
    expect(r3).toMatchObject({ last: true });
    const s = await state(agent);
    expect(s).toMatchObject({ state: "finished", correctCount: 3, total: 3, rank: 1, playersCount: 1 });
    if (s.state === "finished") expect(s.score).toBeGreaterThan(3 * 1000);
  });

  it("blocks answering a future question, a foreign option, and answering before joining", async () => {
    const { agent } = await student("Aline");
    const q = await question(agent);
    const player = await prisma.player.findFirstOrThrow();
    const skip = await agent.post(`/api/play/${code}/answer`).send({ questionId: player.questionOrder[2], optionId: null });
    expect(skip.body.error.code).toBe("WRONG_QUESTION");
    const foreign = await prisma.option.findFirstOrThrow({ where: { questionId: { not: q.question.id } } });
    await agent.post(`/api/play/${code}/answer`).send({ questionId: q.question.id, optionId: foreign.id }).expect(400);
    const stranger = await request(app).post(`/api/play/${code}/answer`).send({ questionId: q.question.id, optionId: null });
    expect(stranger.body.error.code).toBe("NOT_JOINED");
  });

  it("a closed quiz blocks new joins and new answers", async () => {
    const { agent } = await student("Aline");
    const q = await question(agent);
    await prisma.quiz.update({ where: { id: quizId }, data: { status: "CLOSED" } });
    const late = await student("Late");
    expect(late.res.body.error.code).toBe("QUIZ_CLOSED");
    const res = await agent.post(`/api/play/${code}/answer`).send({ questionId: q.question.id, optionId: null });
    expect(res.body.error.code).toBe("QUIZ_CLOSED");
  });
});

describe("play: scoreboard", () => {
  it("doesn't show points until the answer's timer ends", async () => {
    const a = await student("Aline");
    await answer(a.agent, "right");
    const before = leaderboardResponseSchema.parse((await request(app).get(`/api/play/${code}/leaderboard`)).body);
    expect(before.players[0]).toMatchObject({ nickname: "Aline", score: 0, progress: 0 });
    await endTimer("Aline");
    const after = leaderboardResponseSchema.parse((await request(app).get(`/api/play/${code}/leaderboard`)).body);
    expect(after.players[0]!.score).toBeGreaterThan(900);
    expect(after.players[0]!.progress).toBe(1);
  });

  it("ranks by score and reports progress and finished players", async () => {
    const a = await student("Aline");
    const b = await student("Jean");
    for (let i = 0; i < 3; i++) await playOne(a.agent, "Aline");
    await playOne(b.agent, "Jean", "wrong");
    const lb = leaderboardResponseSchema.parse((await request(app).get(`/api/play/${code}/leaderboard`).expect(200)).body);
    expect(lb).toMatchObject({ total: 2, finishedCount: 1, questionCount: 3, status: "OPEN" });
    expect(lb.players.map((p) => [p.nickname, p.progress, p.finished])).toEqual([
      ["Aline", 3, true],
      ["Jean", 1, false],
    ]);
  });

  it("trainer results include every answer", async () => {
    const { agent } = await student("Aline");
    for (let i = 0; i < 3; i++) await playOne(agent, "Aline");
    const trainer = await signedIn("trainer@test.dev");
    const results = (await trainer.get(`/api/quizzes/${quizId}/results`).expect(200)).body;
    expect(results.players[0]).toMatchObject({ rank: 1, nickname: "Aline", correctCount: 3 });
    expect(results.players[0].answers).toHaveLength(3);
    const csv = (await trainer.get(`/api/quizzes/${quizId}/results.csv`).expect(200)).text;
    expect(csv).toContain("Aline");
    expect(csv).toContain("✓");
  });
});
