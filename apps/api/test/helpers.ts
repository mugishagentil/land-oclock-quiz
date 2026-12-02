import request from "supertest";
import { createApp } from "../src/app.js";
import { hashPassword } from "../src/lib/auth.js";
import { prisma } from "../src/lib/prisma.js";

export const app = createApp();

export async function resetDb() {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "Answer", "Player", "Option", "Question", "Quiz", "AuthToken", "AuditLog", "Setting", "User" RESTART IDENTITY CASCADE',
  );
}

export async function makeUser(
  email: string,
  role: "ADMIN" | "TRAINER" = "TRAINER",
  password = "password123",
  extra: { emailVerifiedAt?: Date | null; status?: "ACTIVE" | "PENDING" | "SUSPENDED" } = {},
) {
  return prisma.user.create({
    data: {
      email,
      name: email.split("@")[0]!,
      role,
      passwordHash: await hashPassword(password),
      emailVerifiedAt: "emailVerifiedAt" in extra ? extra.emailVerifiedAt : new Date(),
      status: extra.status ?? "ACTIVE",
    },
  });
}

/** A supertest agent (keeps cookies) that is signed in. */
export async function signedIn(email: string, password = "password123") {
  const agent = request.agent(app);
  await agent.post("/api/auth/login").send({ email, password }).expect(200);
  return agent;
}

export const QUESTIONS = [
  { text: "What does AI stand for?", options: ["Advanced Info", "Artificial Intelligence", "Apple"], correctIndex: 1, timeLimitSec: 20 },
  { text: "AI confident but wrong is…", options: ["Hallucination", "Buffering"], correctIndex: 0, timeLimitSec: 20 },
  { text: "Which is an LLM?", options: ["Excel", "Claude", "Zoom", "Paint"], correctIndex: 1, timeLimitSec: 10 },
];

export { prisma, request };
