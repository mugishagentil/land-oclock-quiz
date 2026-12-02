import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { ActivityEntry, AdminUser } from "@loc/shared";
import { cx } from "../../components/ui";

/** Plain-language labels for the activity log. */
const ACTIONS: Record<string, string> = {
  "user.signup": "signed up",
  "user.google_linked": "linked Google sign-in",
  "user.email_verified": "confirmed their email",
  "user.password_reset_requested": "asked for a password reset",
  "user.password_reset": "reset their password",
  "user.password_changed": "changed their password",
  "quiz.create": "created a draft quiz",
  "quiz.publish": "published a quiz",
  "quiz.duplicate": "duplicated a quiz",
  "quiz.archive": "archived a quiz",
  "quiz.restore": "restored a quiz",
  "admin.user.create": "added a user",
  "admin.user.suspend": "suspended a user",
  "admin.user.reactivate": "reactivated a user",
  "admin.user.approve": "approved a user",
  "admin.user.make_admin": "made a user admin",
  "admin.user.remove_admin": "removed admin from a user",
  "admin.user.verify_email": "confirmed a user's email",
  "admin.user.sign_out": "signed a user out everywhere",
  "admin.user.send_reset": "sent a password-reset email",
  "admin.quiz.close": "closed a quiz",
  "admin.quiz.reopen": "reopened a quiz",
  "admin.quiz.archive": "archived a quiz",
  "admin.quiz.restore": "restored a quiz",
  "admin.quiz.transfer": "moved a quiz to another owner",
  "admin.settings": "changed site settings",
  "mail.failed": "Email could not be sent",
};

export const timeAgo = (iso: string) => {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString();
};

export function ActivityRow({ a }: { a: ActivityEntry }) {
  const what = ACTIONS[a.action] ?? a.action;
  const m = a.meta ?? {};
  const extra = [m.code, m.email, m.to, m.subject, m.method === "google" ? "with Google" : null].filter((x): x is string => typeof x === "string").join(" · ");
  const target =
    a.targetType === "user" && a.targetId ? `/admin/users/${a.targetId}` : a.targetType === "quiz" && a.targetId ? `/dashboard/quizzes/${a.targetId}` : null;
  return (
    <li className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 border-b-2 border-line py-2.5 last:border-0">
      <span className="font-bold">
        {a.actor ? (
          <Link to={`/admin/users/${a.actor.id}`} className="hover:underline">{a.actor.name}</Link>
        ) : a.action.startsWith("mail.") ? (
          "⚠"
        ) : (
          "Someone"
        )}
      </span>
      <span className={cx("font-medium", a.action === "mail.failed" && "font-bold text-bad")}>{what}</span>
      {extra && (target ? <Link to={target} className="text-sm font-semibold text-purple hover:underline">{extra}</Link> : <span className="text-sm font-semibold text-muted">{extra}</span>)}
      <span className="ml-auto text-xs font-semibold text-muted">{timeAgo(a.createdAt)}</span>
    </li>
  );
}

export function UserStatusChip({ user }: { user: Pick<AdminUser, "status" | "role"> }) {
  return (
    <span className="flex flex-wrap gap-1">
      {user.role === "ADMIN" && <Chip className="bg-ink">Admin</Chip>}
      {user.status === "PENDING" && <Chip className="bg-warn-600">Waiting</Chip>}
      {user.status === "SUSPENDED" && <Chip className="bg-bad">Suspended</Chip>}
      {user.status === "ACTIVE" && user.role !== "ADMIN" && <Chip className="bg-ok">Active</Chip>}
    </span>
  );
}

export function Chip({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cx("inline-flex items-center rounded-[var(--radius-game)] px-2 py-0.5 text-[0.7rem] font-bold tracking-wide whitespace-nowrap text-white uppercase", className)}>{children}</span>;
}

export const selectClass =
  "min-h-11 rounded-[var(--radius-game)] border-2 border-line bg-white px-3 text-sm font-bold text-ink focus:border-ink focus:outline-none";
export const searchClass =
  "min-h-11 w-full rounded-[var(--radius-game)] border-2 border-line bg-white px-3.5 font-semibold text-ink placeholder:font-medium placeholder:text-muted focus:border-ink focus:outline-none";

export function Pager({ page, total, pageSize, onPage }: { page: number; total: number; pageSize: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-center gap-3 text-sm font-bold text-white">
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} className="press-3d min-h-10 rounded-[var(--radius-game)] bg-white px-4 text-ink disabled:opacity-40">← Previous</button>
      <span className="tabular-nums">Page {page} of {pages}</span>
      <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)} className="press-3d min-h-10 rounded-[var(--radius-game)] bg-white px-4 text-ink disabled:opacity-40">Next →</button>
    </div>
  );
}

/** Debounced value for search boxes. */
export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
