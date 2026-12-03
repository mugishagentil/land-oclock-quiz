import { createTransport, type Transporter } from "nodemailer";
import { TOKEN_TTL } from "@loc/shared";
import { appUrl, isTest } from "./env.js";

/**
 * Sends the app's emails over SMTP (SMTP_* settings; the live site uses Gmail with an app password).
 * Without SMTP_HOST (local dev) or in tests, emails are collected in `outbox` and, in dev,
 * printed to the console so the links can be opened by hand.
 */
export type Mail = { to: string; subject: string; text: string; html: string };
export const outbox: Mail[] = [];

let transport: Transporter | undefined;
function smtp(): Transporter | null {
  if (isTest() || !process.env.SMTP_HOST) return null;
  const port = Number(process.env.SMTP_PORT ?? 465);
  return (transport ??= createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: port === 587, // STARTTLS is mandatory: never send the password in plain text
    auth: { user: process.env.SMTP_USER ?? "", pass: process.env.SMTP_PASS ?? "" },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  }));
}

export async function sendMail(mail: Mail): Promise<void> {
  const t = smtp();
  if (!t) {
    outbox.push(mail);
    if (outbox.length > 50) outbox.shift();
    if (!isTest()) console.log(`\n✉️  [dev email] to ${mail.to}: ${mail.subject}\n${mail.text}\n`);
    return;
  }
  await t.sendMail({
    from: process.env.MAIL_FROM ?? `Land O'clock Quiz <${process.env.SMTP_USER}>`,
    to: mail.to,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  });
}

/** Fire-and-forget: a mail problem is logged but never fails the request that triggered it. */
export function sendMailLater(mail: Mail, onError?: (e: unknown) => void) {
  sendMail(mail).catch((e) => {
    console.error(`Email to ${mail.to} failed:`, e instanceof Error ? e.message : e);
    onError?.(e);
  });
}

/* ---------- templates ---------- */

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(opts: { name: string; intro: string; button: string; link: string; outro: string }): Pick<Mail, "text" | "html"> {
  const text = `Hi ${opts.name},\n\n${opts.intro}\n\n${opts.link}\n\n${opts.outro}\n\n— Land O'clock Quiz\n${appUrl()}`;
  const html = `<!doctype html><html><body style="margin:0;background:#f0f1fa;font-family:Poppins,Arial,sans-serif;color:#1e1e2c">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fff;border-radius:4px;box-shadow:0 4px 0 rgba(0,0,0,.12)">
<tr><td style="background:#333b7e;padding:20px 28px;border-radius:4px 4px 0 0"><img src="${appUrl()}/logo-on-dark.png" alt="Land O'clock" height="24" style="height:24px"></td></tr>
<tr><td style="padding:28px">
<p style="margin:0 0 12px;font-size:16px;font-weight:700">Hi ${esc(opts.name)},</p>
<p style="margin:0 0 24px;font-size:15px;line-height:1.5">${esc(opts.intro)}</p>
<p style="margin:0 0 24px"><a href="${esc(opts.link)}" style="display:inline-block;background:#ff6033;color:#fff;text-decoration:none;font-weight:700;padding:14px 24px;border-radius:4px;box-shadow:0 4px 0 #e8552c">${esc(opts.button)}</a></p>
<p style="margin:0 0 8px;font-size:13px;color:#8a8fa3;line-height:1.5">${esc(opts.outro)}</p>
<p style="margin:0;font-size:12px;color:#8a8fa3;word-break:break-all">If the button doesn't work, copy this link: ${esc(opts.link)}</p>
</td></tr></table></td></tr></table></body></html>`;
  return { text, html };
}

export const verifyEmailMail = (to: string, name: string, token: string): Mail => ({
  to,
  subject: "Confirm your email for Land O'clock Quiz",
  ...layout({
    name,
    intro: "Thanks for signing up. Please confirm your email address so you can publish your quizzes.",
    button: "Confirm my email",
    link: `${appUrl()}/verify-email?token=${token}`,
    outro: `This link works for ${TOKEN_TTL.verifyEmailHours} hours. If you didn't sign up, you can ignore this email.`,
  }),
});

export const resetPasswordMail = (to: string, name: string, token: string, hours: number = TOKEN_TTL.resetPasswordHours): Mail => ({
  to,
  subject: "Reset your Land O'clock Quiz password",
  ...layout({
    name,
    intro: "Someone (hopefully you) asked to reset the password for your Land O'clock Quiz account.",
    button: "Choose a new password",
    link: `${appUrl()}/reset-password?token=${token}`,
    outro: `This link works for ${hours === 1 ? "1 hour" : `${hours} hours`} and only once. If you didn't ask for it, ignore this email: your password stays the same.`,
  }),
});

export const inviteMail = (to: string, name: string, token: string): Mail => ({
  to,
  subject: "You've been added to Land O'clock Quiz",
  ...layout({
    name,
    intro: "An admin created a Land O'clock Quiz account for you. Choose a password to start making quizzes.",
    button: "Choose my password",
    link: `${appUrl()}/reset-password?token=${token}&welcome=1`,
    outro: `This link works for ${TOKEN_TTL.inviteHours / 24} days. You can also sign in with Google if this is a Google email address.`,
  }),
});

export const approvedMail = (to: string, name: string): Mail => ({
  to,
  subject: "Your Land O'clock Quiz account is ready",
  ...layout({
    name,
    intro: "Good news: your account has been approved. You can now sign in and start making quizzes.",
    button: "Sign in",
    link: `${appUrl()}/login`,
    outro: "See you there!",
  }),
});

export const testMail = (to: string): Mail => ({
  to,
  subject: "Land O'clock Quiz: test email",
  ...layout({
    name: "there",
    intro: "This is a test from the Land O'clock Quiz server. If you can read it, email sending works.",
    button: "Open the quiz site",
    link: appUrl(),
    outro: "No action needed.",
  }),
});
