import { PrismaClient } from "@prisma/client";

// One client per process. In dev, tsx watch reloads modules, so keep it on globalThis
// to avoid opening a new connection pool on every reload.
const g = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = g.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") g.prisma = prisma;
