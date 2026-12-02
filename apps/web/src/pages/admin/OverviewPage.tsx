import { Link } from "react-router";
import { useActivity, useAdminStats } from "../../api/hooks";
import { GameCard, PageTitle, plural, Spinner } from "../../components/ui";
import { ActivityRow } from "./shared";

/** /admin: the whole site at a glance. */
export function OverviewPage() {
  const stats = useAdminStats();
  const activity = useActivity({ page: 1 });
  const s = stats.data;
  return (
    <>
      <PageTitle title="Admin" subtitle="Everything happening on Land O'clock Quiz." />
      {stats.isPending ? (
        <div className="grid place-items-center py-10"><Spinner /></div>
      ) : stats.isError ? (
        <GameCard className="font-bold text-bad">{stats.error.message}</GameCard>
      ) : (
        <>
          {s!.users.pending > 0 && (
            <Link to="/admin/users?status=PENDING" className="press-3d mb-4 flex items-center justify-between rounded-[var(--radius-game)] bg-warn-600 px-5 py-3 font-bold text-white">
              {s!.users.pending} {s!.users.pending === 1 ? "person is" : "people are"} waiting for approval <span>Review →</span>
            </Link>
          )}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile to="/admin/users?role=TRAINER" label="Creators" value={s!.users.creators} sub={s!.users.pending ? `${s!.users.pending} waiting for approval` : undefined} />
            <Tile to="/admin/quizzes?status=OPEN" label="Open quizzes" value={s!.quizzes.open} sub={`${s!.quizzes.draft} drafts · ${s!.quizzes.closed} closed`} />
            <Tile label="Players" value={s!.players.total} sub={`${s!.players.today} in the last 24 h`} />
            <Tile label="Answers" value={s!.answers.total} sub={`${s!.answers.today} in the last 24 h`} />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile to="/admin/users" label="All accounts" value={s!.users.total} sub={`${plural(s!.users.admins, "admin")} · +${s!.users.newThisWeek} this week`} small />
            <Tile to="/admin/users?status=SUSPENDED" label="Suspended" value={s!.users.suspended} small />
            <Tile to="/admin/quizzes" label="All quizzes" value={s!.quizzes.total} small />
            <Tile to="/admin/quizzes?status=ARCHIVED" label="Archived" value={s!.quizzes.archived} small />
          </div>
        </>
      )}

      <GameCard className="mt-6">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-extrabold">Recent activity</h2>
          <Link to="/admin/activity" className="text-sm font-bold text-purple hover:underline">See all →</Link>
        </div>
        {activity.data?.items.length ? (
          <ul className="mt-2">{activity.data.items.slice(0, 12).map((a) => <ActivityRow key={a.id} a={a} />)}</ul>
        ) : (
          <p className="mt-3 font-medium text-muted">{activity.isPending ? "Loading…" : "Nothing yet."}</p>
        )}
      </GameCard>
    </>
  );
}

function Tile({ label, value, sub, to, small }: { label: string; value: number; sub?: string; to?: string; small?: boolean }) {
  const body = (
    <>
      <p className="text-sm font-bold text-muted">{label}</p>
      <p className={small ? "font-display text-2xl font-extrabold tabular-nums" : "font-display text-4xl font-extrabold tabular-nums"}>{value.toLocaleString()}</p>
      {sub && <p className="mt-0.5 text-xs font-semibold text-muted">{sub}</p>}
    </>
  );
  return to ? (
    <Link to={to} className="game-card block p-4 transition-transform hover:-translate-y-0.5 sm:p-5">{body}</Link>
  ) : (
    <div className="game-card p-4 sm:p-5">{body}</div>
  );
}
