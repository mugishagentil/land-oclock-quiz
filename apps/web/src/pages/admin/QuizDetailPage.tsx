import { Link, useNavigate, useParams } from "react-router";
import { useQuiz, useResults, useUpdateQuiz } from "../../api/hooks";
import { joinUrl, LobbyCard, MiniTile, ScoreBar, ScoreboardTitle } from "../../components/game";
import { useConfirm } from "../../components/confirm";
import { copyText, useToast } from "../../components/toast";
import { Button, cx, GameCard, PageTitle, Spinner, StatusChip } from "../../components/ui";

const darkLink =
  "press-3d inline-flex min-h-11 items-center rounded-[var(--radius-game)] bg-ink px-5 text-sm font-bold text-white hover:bg-ink-2";

export function QuizDetailPage() {
  const id = useParams().id ?? "";
  const quiz = useQuiz(id);
  const results = useResults(id);
  const update = useUpdateQuiz(id);
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();

  if (quiz.isPending) return <div className="grid place-items-center py-16"><Spinner /></div>;
  if (quiz.isError) {
    return (
      <GameCard>
        <h1 className="text-xl font-extrabold">Quiz not found</h1>
        <Link to="/admin" className="mt-3 inline-block font-bold text-purple underline underline-offset-4">Back to your quizzes</Link>
      </GameCard>
    );
  }

  const q = quiz.data;
  const url = joinUrl(q.code);
  const players = results.data?.players ?? [];
  const stats = results.data?.questions ?? [];

  const archived = !!q.archivedAt;
  const onArchive = async () => {
    if (archived) {
      update.mutate({ archived: false }, { onSuccess: () => toast("Quiz restored"), onError: (e) => toast(e.message, "error") });
      return;
    }
    const ok = await confirm({
      title: "Archive this quiz?",
      message: <>“{q.title}” will be hidden and closed to students. All players and answers are kept, and you can restore it any time.</>,
      confirmLabel: "Archive quiz",
    });
    if (ok)
      update.mutate({ archived: true }, { onSuccess: () => navigate("/admin"), onError: (e) => toast(e.message, "error") });
  };

  return (
    <>
      <PageTitle
        back={{ to: "/admin", label: "Your quizzes" }}
        title={<span className="flex flex-wrap items-center gap-3">{q.title} <StatusChip status={q.status} />{q.archivedAt && <span className="rounded-[var(--radius-game)] bg-game-night px-2.5 py-1 text-xs font-bold tracking-wide text-white uppercase">Archived</span>}</span>}
        subtitle={`${q.questions.length} questions · ${players.length} ${players.length === 1 ? "player" : "players"}`}
      />

      <LobbyCard url={url} code={q.code} />

      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => copyText(url, toast)}>Copy link</Button>
        <a href={`/host/${q.code}`} target="_blank" rel="noreferrer" className={darkLink}>
          Open host screen ↗
        </a>
        <Button
          variant="light"
          disabled={update.isPending}
          onClick={() =>
            update.mutate(
              { status: q.status === "OPEN" ? "CLOSED" : "OPEN" },
              { onSuccess: (r) => toast(r.status === "OPEN" ? "Quiz reopened" : "Quiz closed: no new answers") },
            )
          }
        >
          {q.status === "OPEN" ? "Close quiz" : "Reopen quiz"}
        </Button>
      </div>

      {/* Results as a scoreboard */}
      <div className="mt-10 mb-4 flex flex-wrap items-center justify-between gap-3">
        <ScoreboardTitle />
        <a
          href={`/api/quizzes/${q.id}/results.csv`}
          aria-disabled={!players.length}
          className={cx(
            "press-3d inline-flex min-h-11 items-center rounded-[var(--radius-game)] bg-white px-5 text-sm font-bold text-ink hover:bg-lavender-2",
            !players.length && "pointer-events-none opacity-50",
          )}
        >
          Download CSV
        </a>
      </div>
      {players.length === 0 ? (
        <div className="rounded-[var(--radius-game)] bg-game-night/70 px-4 py-10 text-center font-bold text-white/85">
          No players yet. Share the link or open the host screen.
        </div>
      ) : (
        <ol className="flex flex-col gap-2">
          {players.map((p) => (
            <ScoreBar
              key={p.nickname}
              rank={p.rank}
              name={p.nickname}
              score={p.score}
              leader={p.rank === 1}
              detail={
                <>
                  {p.correctCount}/{q.questions.length} correct ·{" "}
                  {p.finishedAt ? "Finished" : `On question ${Math.min(p.answers.length + 1, q.questions.length)}`}
                </>
              }
            />
          ))}
        </ol>
      )}

      {/* Questions with answer tiles and a % correct bar */}
      <h2 className="mt-10 mb-4 text-2xl font-extrabold text-white">Questions</h2>
      <ol className="grid gap-3">
        {q.questions.map((qq, i) => {
          const st = stats.find((s) => s.id === qq.id);
          const pct = st && st.answeredCount ? Math.round((st.correctCount / st.answeredCount) * 100) : null;
          return (
            <li key={qq.id} className="game-card grid gap-4 p-4 sm:p-5 lg:grid-cols-[1fr_15rem]">
              <div className="min-w-0">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-bold">
                    <span className="mr-2 text-muted tabular-nums">{i + 1}.</span>
                    {qq.text}
                  </p>
                  <span className="flex-none rounded-full bg-game-night px-3 py-1 text-xs font-bold text-white tabular-nums">{qq.timeLimitSec}s</span>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {qq.options.map((o) => (
                    <MiniTile key={o.id} position={o.position} text={o.text} correct={o.isCorrect} />
                  ))}
                </div>
              </div>
              <div className="self-center">
                {pct === null ? (
                  <p className="text-sm font-semibold text-muted">No answers yet</p>
                ) : (
                  <>
                    <div className="flex items-baseline justify-between">
                      <span className="font-display text-2xl font-extrabold tabular-nums">{pct}%</span>
                      <span className="text-sm font-semibold text-muted">correct</span>
                    </div>
                    <div className="mt-1.5 h-3 overflow-hidden rounded-[2px] bg-lavender" role="img" aria-label={`${pct}% answered correctly`}>
                      <div className={cx("h-full", pct >= 50 ? "bg-ok" : "bg-brand")} style={{ width: `${pct}%` }} />
                    </div>
                    <p className="mt-2 text-xs font-semibold text-muted tabular-nums">
                      {st!.answeredCount} answered
                      {st!.avgElapsedMs != null ? ` · ${(st!.avgElapsedMs / 1000).toFixed(1)}s average` : ""}
                    </p>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {/* Archive (data is never deleted) */}
      <GameCard className="mt-10 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-extrabold">{archived ? "This quiz is archived" : "Archive quiz"}</h2>
          <p className="text-sm font-medium text-muted">
            {archived
              ? "Hidden from your list and closed to students. Restore it to make it active again."
              : "Hides the quiz and closes it to students. Players and answers are always kept."}
          </p>
        </div>
        <Button variant={archived ? "purple" : "light"} className={archived ? undefined : "border-2 border-line"} onClick={onArchive} disabled={update.isPending}>
          {archived ? "Restore quiz" : "Archive quiz"}
        </Button>
      </GameCard>
    </>
  );
}
