import { Link } from "react-router";
import { ShapeIcon } from "../../components/game";
import { PageTitle } from "../../components/ui";

/** Two ways to make a quiz: from blank in the builder, or by uploading a file. */
export function CreateQuizPage() {
  return (
    <>
      <PageTitle title="Create quiz" subtitle="Start from blank, or upload questions you already have." back={{ to: "/dashboard", label: "My quizzes" }} />
      <div className="grid gap-4 md:grid-cols-2">
        <Choice
          to="/dashboard/quizzes/new/blank"
          shape={0}
          title="Start from blank"
          text="Type each question and its answers, tick the correct one and set the timer. Your work saves as you go."
          cta="Open the builder"
        />
        <Choice
          to="/dashboard/quizzes/new/upload"
          shape={3}
          title="Upload a file"
          text="A CSV or .dat file with question, answer1–answer4, correct and time columns. Check it, then create the quiz or fine-tune it in the builder."
          cta="Upload questions"
        />
      </div>
    </>
  );
}

function Choice({ to, shape, title, text, cta }: { to: string; shape: number; title: string; text: string; cta: string }) {
  return (
    <Link to={to} className="game-card group flex flex-col gap-3 p-6 transition-transform hover:-translate-y-0.5 sm:p-8">
      <ShapeIcon index={shape} className="size-10" />
      <h2 className="text-2xl font-extrabold">{title}</h2>
      <p className="font-medium text-muted">{text}</p>
      <span className="press-3d mt-auto inline-flex min-h-12 items-center justify-center self-start rounded-[var(--radius-game)] bg-brand px-6 font-bold text-white group-hover:bg-brand-600">
        {cta} →
      </span>
    </Link>
  );
}
