import { useSearchParams } from "react-router";
import { useActivity } from "../../api/hooks";
import { GameCard, PageTitle, Spinner } from "../../components/ui";
import { ActivityRow, Pager, selectClass } from "./shared";

/** /admin/activity: the log of sign-ups, quiz changes, admin actions and failed emails. */
export function ActivityPage() {
  const [params, setParams] = useSearchParams();
  const type = params.get("type") ?? "";
  const actorId = params.get("actorId") ?? "";
  const page = Number(params.get("page")) || 1;
  const activity = useActivity({ type, actorId, page });
  const setParam = (k: string, v: string) =>
    setParams((p) => {
      const n = new URLSearchParams(p);
      if (v) n.set(k, v);
      else n.delete(k);
      if (k !== "page") n.delete("page");
      return n;
    });

  return (
    <>
      <PageTitle title="Activity" subtitle="Who did what, newest first." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select aria-label="Kind of activity" value={type} onChange={(e) => setParam("type", e.target.value)} className={selectClass}>
          <option value="">Everything</option>
          <option value="user">Accounts</option>
          <option value="quiz">Quizzes</option>
          <option value="admin">Admin actions</option>
          <option value="mail">Email problems</option>
        </select>
        {actorId && (
          <button type="button" onClick={() => setParam("actorId", "")} className="min-h-11 rounded-[var(--radius-game)] bg-white/15 px-3 text-sm font-bold text-white hover:bg-white/25">
            One person only ✕
          </button>
        )}
      </div>
      <GameCard>
        {activity.isPending ? (
          <div className="grid place-items-center py-8"><Spinner /></div>
        ) : activity.isError ? (
          <p className="font-bold text-bad">{activity.error.message}</p>
        ) : activity.data.items.length === 0 ? (
          <p className="font-medium text-muted">Nothing here yet.</p>
        ) : (
          <ul>{activity.data.items.map((a) => <ActivityRow key={a.id} a={a} />)}</ul>
        )}
      </GameCard>
      {activity.data && <Pager page={page} total={activity.data.total} pageSize={activity.data.pageSize} onPage={(p) => setParam("page", String(p))} />}
    </>
  );
}
