/**
 * Creates the first admin from ADMIN_EMAIL / ADMIN_PASSWORD and, if they have no
 * quizzes yet, a sample quiz from samples/ai-accelerator-questions.csv.
 * Safe to run more than once.   npm run db:seed -w @loc/api
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import { parseQuestions, toCreateQuizBody } from "@loc/shared";
import { hashPassword } from "../src/lib/auth.js";
import { createQuiz } from "../src/lib/quizService.js";

try {
  process.loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url)));
} catch {
  /* env comes from the shell (e.g. Vercel) */
}

const prisma = new PrismaClient();

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password || password.length < 8) {
    throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD (8+ characters) before seeding");
  }

  const admin = await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      email,
      name: process.env.ADMIN_NAME ?? "Land O'clock Admin",
      role: "ADMIN",
      emailVerifiedAt: new Date(),
      passwordHash: await hashPassword(password),
    },
  });
  console.log(`Admin ready: ${admin.email}`);

  if ((await prisma.quiz.count({ where: { ownerId: admin.id } })) > 0) return;

  const csv = readFileSync(
    fileURLToPath(new URL("../../../samples/ai-accelerator-questions.csv", import.meta.url)),
    "utf8",
  );
  const quiz = await createQuiz(
    admin.id,
    toCreateQuizBody("AI Accelerator – Sample quiz", parseQuestions(csv)),
    prisma,
  );
  console.log(`Sample quiz created: ${quiz.code} `);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
