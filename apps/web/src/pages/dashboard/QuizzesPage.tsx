import { useState } from "react";
import { Link } from "react-router";
import { useQuizzes } from "../../api/hooks";
import { ShapeIcon, ShapeRow } from "../../components/game";
import { GameCard, PageTitle, plural, Spinner, StatusChip } from "../../components/ui";

/** A link that looks like a coral game button. */
export const coralLink =
  "press-3d inline-flex min-h-12 items-center justify-center rounded-[var(--radius-game)] bg-brand px-6 font-bold text-white hover:bg-brand-600";

export function QuizzesPage() {
  const [showArchived, setShowArchived] = useState(false);
  const quizzes = useQuizzes(true, showArchived);

  return (
    <>
      <PageTitle
        title={showArchived ? "Archived quizzes" : "My quizzes"}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {showArchived ? "Hidden and closed. All results are kept." : "Build or upload a quiz, share the link, watch the scoreboard."}
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              aria-pressed={showArchived}
              className="font-bold text-white underline underline-offset-4 hover:text-white/80"
            >
              {showArchived ? "← Back to active quizzes" : "Show archived"}
            </button>
          </span>
        }
        action={<Link to="/dashboard/quizzes/new" className={coralLink}>Create quiz</Link>}
      />

      {quizzes.isPending ? (
        <div className="grid place-items-center py-16"><Spinner /></div>
      ) : quizzes.isError ? (
        <GameCard className="font-bold text-bad">{quizzes.error.message}</GameCard>
      ) : quizzes.data.length === 0 ? (
        <GameCard className="py-12 text-center">
          <ShapeRow />
          <h2 className="mt-5 text-2xl font-extrabold">{showArchived ? "No archived quizzes" : "No quizzes yet"}</h2>
          {!showArchived && (
            <>
              <p className="mt-1 font-medium text-muted">Start from blank or upload a file of questions.</p>
              <Link to="/dashboard/quizzes/new" className={`${coralLink} mt-6`}>Create your first quiz</Link>
            </>
          )}
        </GameCard>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {quizzes.data.map((q, i) => (
            <li key={q.id}>
              <Link
                to={`/dashboard/quizzes/${q.id}`}
                className="press-3d grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-1 rounded-[var(--radius-game)] bg-white px-4 py-4 text-ink hover:bg-lavender-2 sm:grid-cols-[auto_auto_1fr_auto_auto_auto] sm:px-5"
              >
                <ShapeIcon index={i} className="row-span-2 sm:row-span-1" />
                <span className="font-display text-lg font-extrabold tracking-wider tabular-nums">{q.code}</span>
                <span className="justify-self-end sm:order-last sm:justify-self-auto"><StatusChip status={q.status} opensAt={q.opensAt} /></span>
                <span className="col-span-2 min-w-0 truncate font-bold sm:col-span-1">{q.title}</span>
                <span className="hidden text-sm font-semibold text-muted tabular-nums sm:inline">
                  {plural(q.questionCount, "question")} · {plural(q.playerCount, "player")}
                </span>
                <span className="hidden text-sm font-semibold text-muted sm:inline">{new Date(q.createdAt).toLocaleDateString()}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
