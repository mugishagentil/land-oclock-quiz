import { beforeEach, describe, expect, it } from "vitest";
import { playStateSchema, quizDetailSchema, type PlayState } from "@loc/shared";
import { app, makeUser, prisma, QUESTIONS, request, resetDb, signedIn } from "./helpers.js";

type Agent = ReturnType<typeof request.agent>;
let creator: Agent;

beforeEach(async () => {
  await resetDb();
  await makeUser("creator@test.dev");
  await makeUser("other@test.dev");
  await makeUser("admin@test.dev", "ADMIN");
  creator = await signedIn("creator@test.dev");
});

const blank = { text: "", options: [], correctIndex: -1, timeLimitSec: 20 };
const q1 = { text: "What does AI stand for?", options: ["Advanced Info", "Artificial Intelligence", "Apple", "Auto"], correctIndex: 1, timeLimitSec: 20 };
const q2 = { text: "True or false: AI can be wrong", options: ["True", "False"], correctIndex: 0, timeLimitSec: 10 };

async function detail(agent: Agent, id: string) {
  return quizDetailSchema.parse((await agent.get(`/api/quizzes/${id}`).expect(200)).body);
}

async function publishedQuiz(extra: Record<string, unknown> = {}) {
  const { body } = await creator.post("/api/quizzes").send({ title: "Timed", questions: QUESTIONS }).expect(201);
  if (Object.keys(extra).length) await creator.patch(`/api/quizzes/${body.id}`).send(extra).expect(200);
  return body as { id: string; code: string };
}

const state = async (agent: Agent, code: string): Promise<PlayState> =>
  playStateSchema.parse((await agent.get(`/api/play/${code}/state`).expect(200)).body);

describe("quiz builder: drafts", () => {
  it("saves an unfinished draft that players can't see", async () => {
    const { body } = await creator.post("/api/quizzes/draft").send({ title: "", questions: [q1, blank] }).expect(201);
    const d = await detail(creator, body.id);
    expect(d).toMatchObject({ title: "Untitled quiz", status: "DRAFT", editable: true, playerCount: 0 });
    expect(d.questions[1]!.options).toEqual([]);
    await request(app).get(`/api/play/${body.code}`).expect(404);
  });

  it("publish lists what's missing, then opens the quiz once complete", async () => {
    const { body } = await creator.post("/api/quizzes/draft").send({ title: "Week 4", questions: [q1, { ...q2, correctIndex: -1 }, blank] }).expect(201);
    const fail = await creator.post(`/api/quizzes/${body.id}/publish`).expect(400);
    expect(fail.body.error.details).toEqual(["Question 2: pick the correct answer", "Question 3: the question is empty"]);

    await creator.put(`/api/quizzes/${body.id}/content`).send({ title: "Week 4", questions: [q1, q2] }).expect(204);
    const ok = await creator.post(`/api/quizzes/${body.id}/publish`).expect(200);
    expect(ok.body.status).toBe("OPEN");
    await request(app).get(`/api/play/${body.code}`).expect(200);
    expect(await prisma.auditLog.count({ where: { action: "quiz.publish" } })).toBe(1);
  });

  it("publishing needs a confirmed email", async () => {
    await makeUser("new@test.dev", "TRAINER", "password123", { emailVerifiedAt: null });
    const agent = await signedIn("new@test.dev");
    const { body } = await agent.post("/api/quizzes/draft").send({ title: "Mine", questions: [q1] }).expect(201);
    const res = await agent.post(`/api/quizzes/${body.id}/publish`);
    expect(res.body.error.code).toBe("EMAIL_NOT_VERIFIED");
  });

  it("questions can't change once someone has played; duplicate makes an editable copy", async () => {
    const quiz = await publishedQuiz();
    await request.agent(app).post(`/api/play/${quiz.code}/join`).send({ nickname: "Aline" }).expect(201);
    expect((await detail(creator, quiz.id)).editable).toBe(false);
    const res = await creator.put(`/api/quizzes/${quiz.id}/content`).send({ title: "x", questions: [q1] });
    expect(res.body.error.code).toBe("QUIZ_HAS_PLAYERS");
    expect(await prisma.question.count({ where: { quizId: quiz.id } })).toBe(3);

    const copy = (await creator.post(`/api/quizzes/${quiz.id}/duplicate`).expect(201)).body;
    const d = await detail(creator, copy.id);
    expect(d).toMatchObject({ title: "Timed (copy)", status: "DRAFT", playerCount: 0, editable: true });
    expect(d.questions).toHaveLength(3);
    expect(copy.code).not.toBe(quiz.code);
    await creator.put(`/api/quizzes/${copy.id}/content`).send({ title: "Copy", questions: [q1] }).expect(204);
  });

  it("an open quiz edited into an unfinished state goes back to draft", async () => {
    const quiz = await publishedQuiz();
    await creator.put(`/api/quizzes/${quiz.id}/content`).send({ title: "Timed", questions: [blank] }).expect(204);
    expect((await detail(creator, quiz.id)).status).toBe("DRAFT");
  });

  it("other creators get 404 on every quiz route", async () => {
    const quiz = await publishedQuiz();
    const other = await signedIn("other@test.dev");
    await other.get(`/api/quizzes/${quiz.id}`).expect(404);
    await other.get(`/api/quizzes/${quiz.id}/results`).expect(404);
    await other.get(`/api/quizzes/${quiz.id}/results.csv`).expect(404);
    await other.patch(`/api/quizzes/${quiz.id}`).send({ revealSec: 5 }).expect(404);
    await other.put(`/api/quizzes/${quiz.id}/content`).send({ title: "x", questions: [] }).expect(404);
    await other.post(`/api/quizzes/${quiz.id}/publish`).expect(404);
    await other.post(`/api/quizzes/${quiz.id}/duplicate`).expect(404);
  });

  it("creators have a quiz limit (admin setting); archiving makes room", async () => {
    await prisma.setting.create({ data: { key: "maxQuizzesPerCreator", value: 1 } });
    const first = (await creator.post("/api/quizzes/draft").send({ title: "1", questions: [] }).expect(201)).body;
    const res = await creator.post("/api/quizzes/draft").send({ title: "2", questions: [] });
    expect(res.body.error.code).toBe("LIMIT_REACHED");
    await creator.patch(`/api/quizzes/${first.id}`).send({ archived: true }).expect(200);
    await creator.post("/api/quizzes/draft").send({ title: "2", questions: [] }).expect(201);
  });
});

describe("timers", () => {
  it("'apply to all' sets every question's timer (only before anyone plays)", async () => {
    const quiz = await publishedQuiz();
    await creator.patch(`/api/quizzes/${quiz.id}`).send({ applyTimeLimitSec: 45 }).expect(200);
    const d = await detail(creator, quiz.id);
    expect(d.questions.map((q) => q.timeLimitSec)).toEqual([45, 45, 45]);
    expect(d.defaultTimeLimitSec).toBe(45);
    await request.agent(app).post(`/api/play/${quiz.code}/join`).send({ nickname: "Aline" }).expect(201);
    expect((await creator.patch(`/api/quizzes/${quiz.id}`).send({ applyTimeLimitSec: 30 })).status).toBe(409);
  });

  it("the result-screen time reaches the reveal state", async () => {
    const quiz = await publishedQuiz({ revealSec: 10 });
    const s = request.agent(app);
    await s.post(`/api/play/${quiz.code}/join`).send({ nickname: "Aline" }).expect(201);
    const q = await state(s, quiz.code);
    if (q.state !== "question") throw new Error(q.state);
    await s.post(`/api/play/${quiz.code}/answer`).send({ questionId: q.question.id, optionId: null }).expect(200);
    await prisma.player.updateMany({ data: { pendingRevealAt: new Date(Date.now() - 1000) } });
    const r = await state(s, quiz.code);
    expect(r).toMatchObject({ state: "reveal", revealSec: 10 });
  });

  it("refuses joining before 'opens at' and after 'closes at'", async () => {
    const soon = new Date(Date.now() + 3600_000).toISOString();
    const quiz = await publishedQuiz({ opensAt: soon });
    const pub = await request(app).get(`/api/play/${quiz.code}`).expect(200);
    expect(pub.body).toMatchObject({ status: "OPEN", opensAt: soon });
    const early = await request.agent(app).post(`/api/play/${quiz.code}/join`).send({ nickname: "Early" });
    expect(early.body.error.code).toBe("QUIZ_NOT_OPEN_YET");

    // Opening time passes → joining works.
    await prisma.quiz.update({ where: { id: quiz.id }, data: { opensAt: new Date(Date.now() - 1000) } });
    const s = request.agent(app);
    await s.post(`/api/play/${quiz.code}/join`).send({ nickname: "OnTime" }).expect(201);
    const q = await state(s, quiz.code);
    if (q.state !== "question") throw new Error(q.state);

    // Closing time passes → the quiz reports CLOSED, no joins, no answers.
    await prisma.quiz.update({ where: { id: quiz.id }, data: { closesAt: new Date(Date.now() - 1000) } });
    expect((await request(app).get(`/api/play/${quiz.code}`)).body.status).toBe("CLOSED");
    expect((await request.agent(app).post(`/api/play/${quiz.code}/join`).send({ nickname: "Late" })).status).toBe(403);
    const ans = await s.post(`/api/play/${quiz.code}/answer`).send({ questionId: q.question.id, optionId: null });
    expect(ans.body.error.code).toBe("QUIZ_CLOSED");
    expect((await creator.get("/api/quizzes")).body[0].status).toBe("CLOSED");

    // Reopening by hand clears the passed closing time.
    await creator.patch(`/api/quizzes/${quiz.id}`).send({ status: "OPEN" }).expect(200);
    expect((await request(app).get(`/api/play/${quiz.code}`)).body).toMatchObject({ status: "OPEN", closesAt: null });
  });

  it("checks schedule times", async () => {
    const quiz = await publishedQuiz();
    const past = new Date(Date.now() - 60_000).toISOString();
    expect((await creator.patch(`/api/quizzes/${quiz.id}`).send({ closesAt: past })).status).toBe(400);
    const a = new Date(Date.now() + 7200_000).toISOString();
    const b = new Date(Date.now() + 3600_000).toISOString();
    expect((await creator.patch(`/api/quizzes/${quiz.id}`).send({ opensAt: a, closesAt: b })).status).toBe(400);
    await creator.patch(`/api/quizzes/${quiz.id}`).send({ opensAt: b, closesAt: a }).expect(200);
  });

  it("total time per player: when it runs out, the rest count as unanswered and the player finishes", async () => {
    const quiz = await publishedQuiz({ totalTimeLimitSec: 120 });
    const s = request.agent(app);
    await s.post(`/api/play/${quiz.code}/join`).send({ nickname: "Aline" }).expect(201);
    const q = await state(s, quiz.code);
    if (q.state !== "question") throw new Error(q.state);
    expect(q.endsAt).not.toBeNull();

    // Answer the first question right, then let the whole-quiz time run out.
    const right = await prisma.option.findFirstOrThrow({ where: { questionId: q.question.id, isCorrect: true } });
    await s.post(`/api/play/${quiz.code}/answer`).send({ questionId: q.question.id, optionId: right.id }).expect(200);
    await prisma.player.updateMany({
      data: { joinedAt: new Date(Date.now() - 121_000), pendingRevealAt: new Date(Date.now() - 1000) },
    });
    const done = await state(s, quiz.code);
    expect(done).toMatchObject({ state: "finished", correctCount: 1, total: 3, timeUp: true });
    if (done.state === "finished") expect(done.score).toBeGreaterThan(0);
    const answers = await prisma.answer.findMany({ where: { player: { nickname: "Aline" } } });
    expect(answers).toHaveLength(3);
    expect(answers.every((a) => a.answeredAt)).toBe(true);

    const late = await s.post(`/api/play/${quiz.code}/answer`).send({ questionId: q.question.id, optionId: null });
    expect(late.status).toBeGreaterThanOrEqual(400);
    const results = (await creator.get(`/api/quizzes/${quiz.id}/results`).expect(200)).body;
    expect(results.players[0]).toMatchObject({ nickname: "Aline", correctCount: 1 });
  });

  it("an answer locked in before the time runs out is still revealed first", async () => {
    const quiz = await publishedQuiz({ totalTimeLimitSec: 60 });
    const s = request.agent(app);
    await s.post(`/api/play/${quiz.code}/join`).send({ nickname: "Aline" }).expect(201);
    const q = await state(s, quiz.code);
    if (q.state !== "question") throw new Error(q.state);
    await s.post(`/api/play/${quiz.code}/answer`).send({ questionId: q.question.id, optionId: null }).expect(200);
    await prisma.player.updateMany({ data: { joinedAt: new Date(Date.now() - 61_000), pendingRevealAt: new Date(Date.now() + 5000) } });
    expect((await state(s, quiz.code)).state).toBe("waiting");
  });
});
