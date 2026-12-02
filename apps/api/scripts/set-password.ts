/**
 * Set a trainer/admin password from the server's command line.
 *   npm run admin:set-password -w @loc/api -- admin@landoclock.com
 * The password is typed twice without being shown, so it never lands in shell history.
 * (For automation it can also be piped in on stdin: one line, used for both entries.)
 */
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import { LIMITS } from "@loc/shared";
import { hashPassword } from "../src/lib/auth.js";

try {
  process.loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url)));
} catch {
  /* env from the shell */
}

function ask(prompt: string): Promise<string> {
  const stdin = process.stdin;
  if (!stdin.isTTY) {
    // piped: read one line
    return new Promise((resolve) => {
      let data = "";
      stdin.setEncoding("utf8");
      stdin.on("data", (c) => (data += c));
      stdin.on("end", () => resolve(data.split(/\r?\n/)[0] ?? ""));
    });
  }
  return new Promise((resolve, reject) => {
    process.stdout.write(prompt);
    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (ch: string) => {
      for (const c of ch) {
        if (c === "\r" || c === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          return resolve(value);
        }
        if (c === "\u0003") {
          stdin.setRawMode(false);
          process.stdout.write("\n");
          return reject(new Error("Cancelled"));
        }
        if (c === "\u007f" || c === "\b") value = value.slice(0, -1);
        else value += c;
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const email = (process.argv[2] ?? "").trim().toLowerCase();
  if (!email) throw new Error("Usage: npm run admin:set-password -w @loc/api -- <email>");
  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) throw new Error(`No user with email ${email}`);
    const first = await ask(`New password for ${email}: `);
    const second = process.stdin.isTTY ? await ask("Type it again: ") : first;
    if (first !== second) throw new Error("The two passwords don't match. Nothing changed.");
    if (first.length < LIMITS.passwordMin) throw new Error(`Use at least ${LIMITS.passwordMin} characters. Nothing changed.`);
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(first) } });
    console.log(`Password updated for ${email}.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
