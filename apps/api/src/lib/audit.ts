import type { Request } from "express";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";

/**
 * Writes one row to the activity log. Never throws: a logging problem must not
 * break the action it describes.
 */
export async function audit(
  req: Request | null,
  action: string,
  opts: { actorId?: string | null; targetType?: string; targetId?: string; meta?: Prisma.InputJsonObject } = {},
) {
  try {
    await prisma.auditLog.create({
      data: {
        action,
        actorId: opts.actorId === undefined ? (req?.user?.id ?? null) : opts.actorId,
        targetType: opts.targetType ?? null,
        targetId: opts.targetId ?? null,
        meta: opts.meta,
        ip: req?.ip ?? null,
      },
    });
  } catch (e) {
    console.error("audit log failed", action, e);
  }
}
