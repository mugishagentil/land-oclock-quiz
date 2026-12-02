import { beforeEach, describe, expect, it } from "vitest";
import { leaderboardResponseSchema, playStateSchema } from "@loc/shared";
import { app, makeUser, prisma, QUESTIONS, request, resetDb, signedIn } from "./helpers.js";

let code: string;
let quizId: string;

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

async function state(agent: ReturnType<typeof request.agent>) {
  return playStateSchema.parse((await agent.get(`/api/play/${code}/state`).expect(200)).body);
}

/** Answer the current question correctly (looks up the right option in the DB like a cheater can't). */
async function answerCorrectly(agent: ReturnType<typeof request.agent>) {
  const s = await state(agent);
  if (s.state !== "question") throw new Error("no question");
  const right = await prisma.option.findFirstOrThrow({ where: { questionId: s.question.id, isCorrect: true } });
  return agent.post(`/api/play/${code}/answer`).send({ questionId: s.question.id, optionId: right.id });
}

describe("play", () => {
  it("shows the quiz to anyone with the code; unknown codes 404", async () => {
    const res = await request(app).get(`/api/play/${code}`).expect(200);
    expect(res.body).toEqual({ title: "Week 3", questionCount: 3, status: "OPEN" });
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
    // joining again with the same cookie returns the same player
    const again = await a.agent.post(`/api/play/${code}/join`).send({ nickname: "Other" }).expect(200);
    expect(again.body.player.nickname).toBe("Aline");
  });

  it("never sends isCorrect to students, and keeps the same question + timer on refresh", async () => {
    const { agent } = await student("Aline");
    const raw = (await agent.get(`/api/play/${code}/state`)).body;
    expect(JSON.stringify(raw)).not.toMatch(/isCorrect/i);
    const s1 = await state(agent);
    const s2 = await state(agent);
    if (s1.state !== "question" || s2.state !== "question") throw new Error("expected question");
    expect(s2.question).toEqual(s1.question); // same question, same option order
    expect(s2.servedAt).toBe(s1.servedAt); // timer did not restart
  });

  it("gives students different question orders", async () => {
    const orders = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const { agent } = await student(`S${i}`);
      const s = await state(agent);
      if (s.state === "question") orders.add(s.question.id);
    }
    expect(orders.size).toBeGreaterThan(1);
    const players = await prisma.player.findMany({ select: { questionOrder: true } });
    expect(new Set(players.map((p) => p.questionOrder.join())).size).toBeGreaterThan(1);
  });

  it("scores a full run and finishes with a rank", async () => {
    const { agent } = await student("Aline");
    let last;
    for (let i = 0; i < 3; i++) last = (await answerCorrectly(agent)).body;
    expect(last).toMatchObject({ correct: true, finished: true, streak: 3 });
    const s = await state(agent);
    expect(s).toMatchObject({ state: "finished", correctCount: 3, total: 3, rank: 1, playersCount: 1 });
    if (s.state === "finished") expect(s.score).toBeGreaterThan(3 * 1000); // fast answers + streak bonus
  });

  it("scores a wrong answer and a timeout (null) as 0 and resets the streak", async () => {
    const { agent } = await student("Aline");
    await answerCorrectly(agent);
    const s = await state(agent);
    if (s.state !== "question") throw new Error();
    const wrong = await prisma.option.findFirstOrThrow({ where: { questionId: s.question.id, isCorrect: false } });
    const res = await agent.post(`/api/play/${code}/answer`).send({ questionId: s.question.id, optionId: wrong.id }).expect(200);
    expect(res.body).toMatchObject({ correct: false, points: 0, streak: 0 });
    expect(res.body.correctOptionId).not.toBe(wrong.id);

    const s3 = await state(agent);
    if (s3.state !== "question") throw new Error();
    const timeout = await agent.post(`/api/play/${code}/answer`).send({ questionId: s3.question.id, optionId: null }).expect(200);
    expect(timeout.body).toMatchObject({ correct: false, points: 0, finished: true });
  });

  it("blocks answering twice, answering a future question, and answering before joining", async () => {
    const { agent } = await student("Aline");
    const s = await state(agent);
    if (s.state !== "question") throw new Error();
    const opt = s.question.options[0]!.id;
    await agent.post(`/api/play/${code}/answer`).send({ questionId: s.question.id, optionId: opt }).expect(200);
    const twice = await agent.post(`/api/play/${code}/answer`).send({ questionId: s.question.id, optionId: opt });
    expect(twice.status).toBe(409);

    const player = await prisma.player.findFirstOrThrow();
    const future = player.questionOrder[2]!;
    const skip = await agent.post(`/api/play/${code}/answer`).send({ questionId: future, optionId: null });
    expect(skip.body.error.code).toBe("WRONG_QUESTION");

    const stranger = await request(app).post(`/api/play/${code}/answer`).send({ questionId: future, optionId: null });
    expect(stranger.body.error.code).toBe("NOT_JOINED");
  });

  it("rejects an option from another question", async () => {
    const { agent } = await student("Aline");
    const s = await state(agent);
    if (s.state !== "question") throw new Error();
    const foreign = await prisma.option.findFirstOrThrow({ where: { questionId: { not: s.question.id } } });
    await agent.post(`/api/play/${code}/answer`).send({ questionId: s.question.id, optionId: foreign.id }).expect(400);
  });

  it("counts late answers as wrong even if the option is right", async () => {
    const { agent } = await student("Aline");
    const s = await state(agent);
    if (s.state !== "question") throw new Error();
    // pretend the question was served 2 minutes ago
    await prisma.answer.updateMany({ data: { servedAt: new Date(Date.now() - 120_000) } });
    const right = await prisma.option.findFirstOrThrow({ where: { questionId: s.question.id, isCorrect: true } });
    const res = await agent.post(`/api/play/${code}/answer`).send({ questionId: s.question.id, optionId: right.id }).expect(200);
    expect(res.body).toMatchObject({ correct: false, points: 0 });
  });

  it("a closed quiz blocks new joins and new answers", async () => {
    const { agent } = await student("Aline");
    const s = await state(agent);
    await prisma.quiz.update({ where: { id: quizId }, data: { status: "CLOSED" } });
    const late = await student("Late");
    expect(late.res.status).toBe(403);
    expect(late.res.body.error.code).toBe("QUIZ_CLOSED");
    if (s.state !== "question") throw new Error();
    const res = await agent.post(`/api/play/${code}/answer`).send({ questionId: s.question.id, optionId: null });
    expect(res.body.error.code).toBe("QUIZ_CLOSED");
  });

  it("leaderboard ranks by score and reports progress", async () => {
    const a = await student("Aline");
    const b = await student("Jean");
    await answerCorrectly(a.agent);
    await answerCorrectly(a.agent);
    await answerCorrectly(b.agent);
    const lb = leaderboardResponseSchema.parse((await request(app).get(`/api/play/${code}/leaderboard`).expect(200)).body);
    expect(lb).toMatchObject({ total: 2, finishedCount: 0, questionCount: 3, status: "OPEN" });
    expect(lb.players.map((p) => [p.nickname, p.progress])).toEqual([
      ["Aline", 2],
      ["Jean", 1],
    ]);
  });

  it("trainer results include every answer", async () => {
    const { agent } = await student("Aline");
    for (let i = 0; i < 3; i++) await answerCorrectly(agent);
    const trainer = await signedIn("trainer@test.dev");
    const results = (await trainer.get(`/api/quizzes/${quizId}/results`).expect(200)).body;
    expect(results.players[0]).toMatchObject({ rank: 1, nickname: "Aline", correctCount: 3 });
    expect(results.players[0].answers).toHaveLength(3);
    expect(results.questions.every((q: { correctCount: number }) => q.correctCount === 1)).toBe(true);
    const csv = (await trainer.get(`/api/quizzes/${quizId}/results.csv`).expect(200)).text;
    expect(csv).toContain("Aline");
    expect(csv).toContain("✓");
  });
});
