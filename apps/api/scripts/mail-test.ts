/**
 * Sends one test email through the SMTP settings in apps/api/.env (the landoclock.com mailbox).
 *   npm run mail:test -w @loc/api -- you@example.com
 */
import { fileURLToPath } from "node:url";

try {
  process.loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url)));
} catch {
  /* env from the shell */
}

const to = process.argv[2];
if (!to || !to.includes("@")) {
  console.error("Usage: npm run mail:test -w @loc/api -- you@example.com");
  process.exit(1);
}
if (!process.env.SMTP_HOST) {
  console.error("SMTP_HOST is not set in apps/api/.env, so emails would only be printed. Set the SMTP_* values first.");
  process.exit(1);
}
const { sendMail, testMail } = await import("../src/lib/mailer.js");
try {
  await sendMail(testMail(to));
  console.log(`Sent ✔  Check the inbox (and spam folder) of ${to}.`);
} catch (e) {
  console.error("Sending failed:", e instanceof Error ? e.message : e);
  process.exit(1);
}
