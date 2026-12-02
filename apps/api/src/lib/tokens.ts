import { createHash, randomBytes } from "node:crypto";
import type { TokenType } from "@prisma/client";
import { HttpError } from "./errors.js";
import { prisma } from "./prisma.js";

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/**
 * Makes a single-use link token. Only its sha256 is stored, so a database leak
 * doesn't reveal working links. Older unused tokens of the same type stop working.
 */
export async function createToken(userId: string, type: TokenType, hours: number): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  await prisma.$transaction([
    prisma.authToken.updateMany({ where: { userId, type, usedAt: null }, data: { usedAt: now } }),
    prisma.authToken.create({
      data: { userId, type, tokenHash: sha256(token), expiresAt: new Date(now.getTime() + hours * 3600_000) },
    }),
  ]);
  return token;
}

/** Uses up a token and returns its user id, or throws TOKEN_INVALID. */
export async function consumeToken(token: string, type: TokenType): Promise<string> {
  const now = new Date();
  const row = await prisma.authToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!row || row.type !== type || row.usedAt || row.expiresAt <= now) {
    throw new HttpError(400, "TOKEN_INVALID", "This link is invalid or has expired. Ask for a new one.");
  }
  // Conditional write: two clicks on the same link can't both succeed.
  const done = await prisma.authToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: now } });
  if (done.count === 0) throw new HttpError(400, "TOKEN_INVALID", "This link has already been used.");
  return row.userId;
}

/** How many links of this type were sent to the user in the last hour (for the resend limit). */
export const recentTokenCount = (userId: string, type: TokenType) =>
  prisma.authToken.count({ where: { userId, type, createdAt: { gt: new Date(Date.now() - 3600_000) } } });
