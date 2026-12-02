import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { AdminQuiz, AdminUpdateQuizBody } from "@loc/shared";
import { useAdminQuizzes, useAdminUpdateQuiz, useAdminUsers } from "../../api/hooks";
import { useConfirm } from "../../components/confirm";
import { useToast } from "../../components/toast";
import { Button, GameCard, PageTitle, plural, Spinner, StatusChip } from "../../components/ui";
import { Pager, searchClass, selectClass, timeAgo, useDebounced } from "./shared";

/** /admin/quizzes: every quiz on the site, whoever made it. */
export function AllQuizzesPage() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const status = params.get("status") ?? "";
  const ownerId = params.get("ownerId") ?? "";
  const page = Number(params.get("page")) || 1;
  const dq = useDebounced(q);
  const quizzes = useAdminQuizzes({ q: dq, status, ownerId, page });
  const [moving, setMoving] = useState<AdminQuiz | null>(null);

  const setParam = (k: string, v: string) =>
    setParams((p) => {
      const n = new URLSearchParams(p);
      if (v) n.set(k, v);
      else n.delete(k);
      if (k !== "page") n.delete("page");
      return n;
    });
  useEffect(() => {
    if ((params.get("q") ?? "") !== dq) setParam("q", dq);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq]);

  const ownerName = ownerId && quizzes.data?.items[0]?.owner.id === ownerId ? quizzes.data.items[0].owner.name : null;

  return (
    <>
      <PageTitle title="All quizzes" subtitle={quizzes.data ? `${quizzes.data.total} ${quizzes.data.total === 1 ? "quiz" : "quizzes"}` : " "} />
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto]">
        <label className="sr-only" htmlFor="quiz-search">Search quizzes</label>
        <input id="quiz-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title, code or owner" className={searchClass} />
        <select aria-label="Status" value={status} onChange={(e) => setParam("status", e.target.value)} className={selectClass}>
          <option value="">Everything</option>
          <option value="OPEN">Open</option>
          <option value="CLOSED">Closed</option>
          <option value="DRAFT">Drafts</option>
          <option value="ARCHIVED">Archived</option>
        </select>
      </div>
      {ownerId && (
        <p className="mb-3 flex items-center gap-2 font-bold text-white">
          Owner: {ownerName ?? "one user"}
          <button type="button" onClick={() => setParam("ownerId", "")} className="rounded-[var(--radius-game)] bg-white/15 px-2 py-0.5 text-sm hover:bg-white/25">✕ Clear</button>
        </p>
      )}

      {quizzes.isPending ? (
        <div className="grid place-items-center py-10"><Spinner /></div>
      ) : quizzes.isError ? (
        <GameCard className="font-bold text-bad">{quizzes.error.message}</GameCard>
      ) : quizzes.data.items.length === 0 ? (
        <GameCard className="text-center font-bold text-muted">No quizzes match.</GameCard>
      ) : (
        <ul className="flex flex-col gap-2">
          {quizzes.data.items.map((quiz) => <QuizRow key={quiz.id} quiz={quiz} onMove={() => setMoving(quiz)} />)}
        </ul>
      )}
      {quizzes.data && <Pager page={page} total={quizzes.data.total} pageSize={quizzes.data.pageSize} onPage={(p) => setParam("page", String(p))} />}
      {moving && <MoveDialog quiz={moving} onClose={() => setMoving(null)} />}
    </>
  );
}

function QuizRow({ quiz, onMove }: { quiz: AdminQuiz; onMove: () => void }) {
  const update = useAdminUpdateQuiz();
  const confirm = useConfirm();
  const toast = useToast();
  const run = (body: AdminUpdateQuizBody, done: string) =>
    update.mutate({ id: quiz.id, ...body }, { onSuccess: () => toast(done), onError: (e) => toast(e.message, "error") });

  const small = "min-h-9 border-2 border-line px-3 text-sm";
  return (
    <li className="game-card flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
      <Link to={`/dashboard/quizzes/${quiz.id}`} className="min-w-0 flex-1 basis-60 hover:text-purple">
        <span className="block truncate font-bold">{quiz.title}</span>
        <span className="text-xs font-semibold text-muted tabular-nums">
          {quiz.code} · {plural(quiz.questionCount, "question")} · {plural(quiz.playerCount, "player")} · {timeAgo(quiz.createdAt)}
        </span>
      </Link>
      <Link to={`/admin/users/${quiz.owner.id}`} className="min-w-0 basis-40 truncate text-sm font-semibold text-muted hover:text-purple" title={quiz.owner.email}>
        {quiz.owner.name}
      </Link>
      {quiz.archivedAt ? <span className="text-xs font-bold text-muted uppercase">Archived</span> : <StatusChip status={quiz.status} opensAt={quiz.opensAt} />}
      <div className="flex flex-wrap gap-1.5">
        {!quiz.archivedAt && quiz.status === "OPEN" && (
          <Button variant="light" className={small} disabled={update.isPending} onClick={() => run({ status: "CLOSED" }, "Quiz closed")}>Close</Button>
        )}
        {!quiz.archivedAt && quiz.status === "CLOSED" && (
          <Button variant="light" className={small} disabled={update.isPending} onClick={() => run({ status: "OPEN" }, "Quiz reopened")}>Reopen</Button>
        )}
        {quiz.archivedAt ? (
          <Button variant="light" className={small} disabled={update.isPending} onClick={() => run({ archived: false }, "Quiz restored")}>Restore</Button>
        ) : (
          <Button
            variant="light"
            className={small}
            disabled={update.isPending}
            onClick={async () => {
              const ok = await confirm({
                title: "Archive this quiz?",
                message: `“${quiz.title}” will be hidden and closed to students. Players and answers are kept, and it can be restored.`,
                confirmLabel: "Archive",
              });
              if (ok) run({ archived: true }, "Quiz archived");
            }}
          >
            Archive
          </Button>
        )}
        <Button variant="light" className={small} onClick={onMove}>Move…</Button>
      </div>
    </li>
  );
}

/** Moves a quiz to another account (for example when a creator leaves). */
function MoveDialog({ quiz, onClose }: { quiz: AdminQuiz; onClose: () => void }) {
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const users = useAdminUsers({ q: dq, status: "ACTIVE", page: 1 });
  const update = useAdminUpdateQuiz();
  const toast = useToast();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#1e1e2c]/70 px-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="move-title" className="game-card w-full max-w-md p-6 text-ink">
        <h2 id="move-title" className="text-xl font-extrabold">Move “{quiz.title}”</h2>
        <p className="mt-1 text-sm font-medium text-muted">Now owned by {quiz.owner.name}. Pick the new owner; players and results move with it.</p>
        <label className="sr-only" htmlFor="move-search">Find a user</label>
        <input id="move-search" autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or email" className={`${searchClass} mt-4`} />
        <ul className="mt-3 max-h-72 overflow-y-auto">
          {users.data?.items
            .filter((u) => u.id !== quiz.owner.id)
            .map((u) => (
              <li key={u.id}>
                <button
                  type="button"
                  disabled={update.isPending}
                  onClick={() =>
                    update.mutate(
                      { id: quiz.id, ownerId: u.id },
                      {
                        onSuccess: () => {
                          toast(`Moved to ${u.name}`);
                          onClose();
                        },
                        onError: (e) => toast(e.message, "error"),
                      },
                    )
                  }
                  className="w-full rounded-[var(--radius-game)] px-3 py-2 text-left hover:bg-lavender-2"
                >
                  <span className="block font-bold">{u.name}</span>
                  <span className="block text-sm font-semibold text-muted">{u.email}</span>
                </button>
              </li>
            ))}
          {users.data && users.data.items.filter((u) => u.id !== quiz.owner.id).length === 0 && <li className="px-3 py-2 font-medium text-muted">No one matches.</li>}
        </ul>
        <div className="mt-4 flex justify-end">
          <Button type="button" variant="light" className="border-2 border-line" onClick={onClose}>Cancel</Button>
        </div>
      </div>
    </div>
  );
}
