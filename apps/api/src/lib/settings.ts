import { LIMITS, siteSettingsSchema, type SiteSettings } from "@loc/shared";
import { prisma } from "./prisma.js";

export const DEFAULT_SETTINGS: SiteSettings = {
  signupsEnabled: true,
  requireApproval: false,
  googleEnabled: true,
  maxQuizzesPerCreator: LIMITS.quizzesPerCreator,
  defaultTimeLimitSec: LIMITS.defaultTimeSec,
};

/** The admin switches: stored rows over the defaults. Unknown or broken rows are ignored. */
export async function getSettings(): Promise<SiteSettings> {
  const rows = await prisma.setting.findMany();
  const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows) if (r.key in DEFAULT_SETTINGS) merged[r.key] = r.value;
  const parsed = siteSettingsSchema.safeParse(merged);
  return parsed.success ? parsed.data : DEFAULT_SETTINGS;
}

export async function saveSettings(changes: Partial<SiteSettings>, updatedById: string) {
  await prisma.$transaction(
    Object.entries(changes)
      .filter(([, v]) => v !== undefined)
      .map(([key, value]) =>
        prisma.setting.upsert({
          where: { key },
          update: { value: value as never, updatedById },
          create: { key, value: value as never, updatedById },
        }),
      ),
  );
  return getSettings();
}
