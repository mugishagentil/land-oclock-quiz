import { Link, useParams } from "react-router";
import type { AdminUpdateUserBody } from "@loc/shared";
import { useAdminSendReset, useAdminUpdateUser, useAdminUser, useMe } from "../../api/hooks";
import { useConfirm } from "../../components/confirm";
import { useToast } from "../../components/toast";
import { Button, GameCard, PageTitle, plural, Spinner, StatusChip } from "../../components/ui";
import { ActivityRow, timeAgo, UserStatusChip } from "./shared";
import { Avatar } from "./UsersPage";

/** /admin/users/:id: one account, its quizzes and what it did, plus every admin action. */
export function UserDetailPage() {
  const { id = "" } = useParams();
  const detail = useAdminUser(id);
  const me = useMe();
  const update = useAdminUpdateUser(id);
  const sendReset = useAdminSendReset(id);
  const confirm = useConfirm();
  const toast = useToast();

  if (detail.isPending) return <div className="grid place-items-center py-16"><Spinner /></div>;
  if (detail.isError) {
    return (
      <>
        <PageTitle title="User" back={{ to: "/admin/users", label: "Users" }} />
        <GameCard className="font-bold text-bad">{detail.error.message}</GameCard>
      </>
    );
  }
  const { user: u, quizzes, activity } = detail.data;
  const isMe = me.data?.id === u.id;

  const act = async (body: AdminUpdateUserBody, done: string, ask?: { title: string; message: string; confirmLabel: string; danger?: boolean }) => {
    if (ask && !(await confirm(ask))) return;
    update.mutate(body, { onSuccess: () => toast(done), onError: (e) => toast(e.message, "error") });
  };

  const openQuizzes = quizzes.filter((q) => q.status === "OPEN" && !q.archivedAt).length;

  return (
    <>
      <PageTitle
        back={{ to: "/admin/users", label: "Users" }}
        title={
          <span className="flex items-center gap-3">
            <Avatar name={u.name} url={u.avatarUrl} size="size-12" />
            <span className="min-w-0 break-words">{u.name}</span>
          </span>
        }
        subtitle={u.email}
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
        <GameCard>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-extrabold">Account</h2>
            <UserStatusChip user={u} />
          </div>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="font-bold">Role</dt><dd className="font-semibold text-muted">{u.role === "ADMIN" ? "Admin" : "Creator"}</dd>
            <dt className="font-bold">Email</dt><dd className="font-semibold text-muted">{u.emailVerified ? "Confirmed" : "Not confirmed"}</dd>
            <dt className="font-bold">Sign-in</dt>
            <dd className="font-semibold text-muted">{[u.hasPassword && "Password", u.googleLinked && "Google"].filter(Boolean).join(" + ") || "None yet (invite pending)"}</dd>
            <dt className="font-bold">Joined</dt><dd className="font-semibold text-muted">{new Date(u.createdAt).toLocaleDateString()}</dd>
            <dt className="font-bold">Last sign-in</dt><dd className="font-semibold text-muted">{u.lastLoginAt ? timeAgo(u.lastLoginAt) : "Never"}</dd>
            <dt className="font-bold">Quizzes</dt><dd className="font-semibold text-muted">{u.quizCount}</dd>
          </dl>

          {isMe ? (
            <p className="mt-5 rounded-[var(--radius-game)] bg-lavender-2 p-3 text-sm font-semibold">This is you. Manage your own account from <Link to="/dashboard/account" className="font-bold text-purple hover:underline">My account</Link>.</p>
          ) : (
            <div className="mt-5 flex flex-wrap gap-2">
              {u.status === "PENDING" && (
                <Button variant="dark" disabled={update.isPending} onClick={() => act({ status: "ACTIVE" }, "Approved. They've been emailed.")}>Approve</Button>
              )}
              {u.status === "SUSPENDED" ? (
                <Button variant="dark" disabled={update.isPending} onClick={() => act({ status: "ACTIVE" }, "Account reactivated")}>Reactivate</Button>
              ) : (
                <Button
                  variant="light"
                  className="border-2 border-line text-bad"
                  disabled={update.isPending}
                  onClick={() =>
                    act({ status: "SUSPENDED" }, "Account suspended", {
                      title: `Suspend ${u.name}?`,
                      message: `They are signed out right away and can't sign in again until you reactivate them.${openQuizzes ? ` Their ${openQuizzes} open ${openQuizzes === 1 ? "quiz closes" : "quizzes close"} too.` : ""} Nothing is deleted.`,
                      confirmLabel: "Suspend",
                      danger: true,
                    })
                  }
                >
                  Suspend
                </Button>
              )}
              {u.role === "ADMIN" ? (
                <Button
                  variant="light"
                  className="border-2 border-line"
                  disabled={update.isPending}
                  onClick={() => act({ role: "TRAINER" }, "Admin removed", { title: "Remove admin?", message: `${u.name} becomes a creator and loses the admin console.`, confirmLabel: "Remove admin" })}
                >
                  Remove admin
                </Button>
              ) : (
                <Button
                  variant="light"
                  className="border-2 border-line"
                  disabled={update.isPending}
                  onClick={() =>
                    act({ role: "ADMIN" }, `${u.name} is now an admin`, {
                      title: "Make admin?",
                      message: `${u.name} will be able to manage every user, quiz and setting on the site.`,
                      confirmLabel: "Make admin",
                      danger: true,
                    })
                  }
                >
                  Make admin
                </Button>
              )}
              {!u.emailVerified && (
                <Button variant="light" className="border-2 border-line" disabled={update.isPending} onClick={() => act({ emailVerified: true }, "Email marked as confirmed")}>
                  Mark email confirmed
                </Button>
              )}
              <Button
                variant="light"
                className="border-2 border-line"
                disabled={sendReset.isPending}
                onClick={() => sendReset.mutate(undefined, { onSuccess: () => toast(`Password link sent to ${u.email}`), onError: (e) => toast(e.message, "error") })}
              >
                Send password link
              </Button>
              <Button
                variant="light"
                className="border-2 border-line"
                disabled={update.isPending}
                onClick={() => act({ signOutEverywhere: true }, "Signed out on every device", { title: "Sign out everywhere?", message: `${u.name} is signed out on every device and has to sign in again.`, confirmLabel: "Sign out" })}
              >
                Sign out everywhere
              </Button>
            </div>
          )}
        </GameCard>

        <GameCard>
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-extrabold">Quizzes</h2>
            {quizzes.length > 0 && <Link to={`/admin/quizzes?ownerId=${u.id}`} className="text-sm font-bold text-purple hover:underline">Manage →</Link>}
          </div>
          {quizzes.length === 0 ? (
            <p className="mt-3 font-medium text-muted">No quizzes yet.</p>
          ) : (
            <ul className="mt-2">
              {quizzes.map((q) => (
                <li key={q.id} className="border-b-2 border-line last:border-0">
                  <Link to={`/dashboard/quizzes/${q.id}`} className="flex items-center gap-3 py-2.5 hover:text-purple">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{q.title}</span>
                      <span className="text-xs font-semibold text-muted tabular-nums">{q.code} · {plural(q.questionCount, "question")} · {plural(q.playerCount, "player")}</span>
                    </span>
                    {q.archivedAt ? <span className="text-xs font-bold text-muted uppercase">Archived</span> : <StatusChip status={q.status} opensAt={q.opensAt} />}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </GameCard>
      </div>

      <GameCard className="mt-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-extrabold">Activity</h2>
          <Link to={`/admin/activity?actorId=${u.id}`} className="text-sm font-bold text-purple hover:underline">See all →</Link>
        </div>
        {activity.length === 0 ? <p className="mt-3 font-medium text-muted">Nothing yet.</p> : <ul className="mt-2">{activity.map((a) => <ActivityRow key={a.id} a={a} />)}</ul>}
      </GameCard>
    </>
  );
}
