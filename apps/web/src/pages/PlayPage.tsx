import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { LIMITS, type PlayState } from "@loc/shared";
import { ApiError } from "../api/client";
import { keys, useAnswer, useJoin, useNext, usePlayState, usePublicQuiz } from "../api/hooks";
import { AnswerTile, Countdown, Pill, questionTextClass, tileGridFor, tileSizeFor, useCountdown } from "../components/game";
import { Button, cx, PlayShell, Spinner } from "../components/ui";
import { gameInput } from "./JoinPage";

type QuestionState = Extract<PlayState, { state: "question" }>;
type WaitingState = Extract<PlayState, { state: "waiting" }>;
type RevealState = Extract<PlayState, { state: "reveal" }>;

export function PlayPage() {
  const code = (useParams().code ?? "").toUpperCase();
  const quiz = usePublicQuiz(code);
  const state = usePlayState(code);

  if (quiz.isError) {
    const notFound = quiz.error instanceof ApiError && quiz.error.status === 404;
    return (
      <Message
        title={notFound ? "Quiz not found" : "Can't load the quiz"}
        text={notFound ? `There is no quiz with code ${code}. Check the link with your trainer.` : quiz.error.message}
        action={<Link to="/" className="font-semibold text-brand underline underline-offset-4">Try another code</Link>}
      />
    );
  }
  if (quiz.isPending || state.isPending) return <Loading />;
  if (state.isError) return <Message title="Something went wrong" text={state.error.message} />;

  const s = state.data;
  if (s.state === "not_joined") {
    if (quiz.data.status !== "OPEN") return <Message title="Quiz closed" text="This quiz is not accepting new players any more." />;
    return <NicknameForm code={code} title={quiz.data.title} count={quiz.data.questionCount} />;
  }
  if (s.state === "finished") return <Finished code={code} state={s} title={quiz.data.title} />;
  if (s.state === "reveal") return <Reveal key={`reveal-${s.question.id}`} code={code} state={s} />;
  // "question" and "waiting" share one screen (same key) so the timer and tiles don't jump
  return <QuestionScreen key={s.question.id} code={code} state={s} fetchedAt={state.dataUpdatedAt} />;
}

function Loading() {
  return (
    <PlayShell>
      <div className="grid flex-1 place-items-center"><Spinner /></div>
    </PlayShell>
  );
}

function Message({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return (
    <PlayShell>
      <div className="flex flex-1 items-center justify-center px-4 pb-16 text-center">
        <div className="max-w-sm">
          <h1 className="text-3xl font-bold">{title}</h1>
          <p className="mt-2 text-white/70">{text}</p>
          {action && <div className="mt-6">{action}</div>}
        </div>
      </div>
    </PlayShell>
  );
}

function NicknameForm({ code, title, count }: { code: string; title: string; count: number }) {
  const join = useJoin(code);
  const [name, setName] = useState("");
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) join.mutate(name.trim());
  };
  return (
    <PlayShell>
      <div className="flex flex-1 flex-col items-center justify-center px-4 pb-16 text-center">
        <p className="text-xs font-bold tracking-[0.25em] text-white/80 uppercase">AI Accelerator</p>
        <h1 className="mt-2 max-w-md text-2xl font-bold sm:text-3xl">{title}</h1>
        <p className="mt-1 text-white/80">{count} questions · answer fast for more points</p>
        <form onSubmit={onSubmit} className="game-card mt-6 w-full max-w-xs p-4">
          <label htmlFor="nick" className="sr-only">Your nickname</label>
          <input
            id="nick"
            autoFocus
            required
            maxLength={LIMITS.nicknameMax}
            autoComplete="off"
            placeholder="Nickname"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={gameInput}
          />
          <Button type="submit" variant="dark" size="lg" className="mt-3 w-full text-lg" disabled={join.isPending || !name.trim()}>
            {join.isPending ? "Joining…" : "OK, go!"}
          </Button>
          {join.isError && <p role="alert" className="mt-3 text-sm font-semibold text-bad">{join.error.message}</p>}
        </form>
      </div>
    </PlayShell>
  );
}

/**
 * The question, while it can be answered ("question") and after the student has locked in an
 * answer but the timer is still running ("waiting"). Results appear only when the timer ends.
 */
function QuestionScreen({ code, state, fetchedAt }: { code: string; state: QuestionState | WaitingState; fetchedAt: number }) {
  const qc = useQueryClient();
  const answer = useAnswer(code);
  const waiting = state.state === "waiting";
  const [picked, setPicked] = useState<string | null>(waiting ? state.pickedOptionId : null);
  const [locked, setLocked] = useState(waiting);
  const sent = useRef(waiting);
  const { question } = state;
  const limitMs = question.timeLimitSec * 1000;

  // Server clock minus our clock at the moment the state arrived.
  const skewMs = new Date(state.serverNow).getTime() - fetchedAt;
  // The timer always counts down to the same moment: servedAt + time limit (= revealAt).
  const [startedAt, setStartedAt] = useState(() =>
    state.state === "waiting" ? new Date(new Date(state.revealAt).getTime() - limitMs).toISOString() : state.servedAt,
  );
  const refresh = () => qc.invalidateQueries({ queryKey: keys.playState(code) });

  const submit = (optionId: string | null) => {
    if (sent.current) return;
    sent.current = true;
    setPicked(optionId);
    setLocked(true);
    answer.mutate(
      { questionId: question.id, optionId },
      {
        onSuccess: (r) => {
          setStartedAt(new Date(new Date(r.revealAt).getTime() - limitMs).toISOString());
          void refresh(); // → "waiting" (or "reveal" if the time is already up)
        },
        onError: (e) => {
          // Out of sync (already answered elsewhere, closed, …): reload the real state.
          if (e instanceof ApiError && e.code !== "NETWORK") void refresh();
          else {
            sent.current = false;
            setLocked(false);
          }
        },
      },
    );
  };

  // At 0: if not answered yet, send "no answer"; if locked in, fetch the reveal.
  const left = useCountdown(startedAt, question.timeLimitSec, skewMs, () => (sent.current ? void refresh() : submit(null)));
  const tileSize = tileSizeFor(question.options.map((o) => o.text));

  return (
    <PlayShell right={<Pill>{state.score.toLocaleString()} pts</Pill>}>
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-3 px-3 pb-3 sm:gap-4 sm:px-4 sm:pb-4">
        <h1
          className={cx(
            "game-card px-4 py-4 text-center font-display leading-snug font-bold text-balance sm:px-8 sm:py-7",
            questionTextClass(question.text),
          )}
        >
          {question.text}
        </h1>
        {/* Takes the space that's left; shrinks first when the text is long */}
        <div className="flex min-h-16 flex-1 items-center justify-between gap-4 px-1">
          <Countdown
            leftMs={left}
            limitSec={question.timeLimitSec}
            className="text-[1.15rem] sm:text-2xl [@media(max-height:760px)]:size-16 [@media(max-height:760px)]:text-[0.85rem]"
          />
          {locked ? (
            <p role="status" className="press-3d rounded-[var(--radius-game)] bg-white px-4 py-2.5 text-center text-sm font-extrabold text-ink sm:text-base">
              {picked ? "Answer locked in ✓" : "Time's up"}
              <span className="block text-xs font-semibold text-muted">Result when the timer ends</span>
            </p>
          ) : (
            <Pill className="text-base">{state.index + 1} / {state.total}</Pill>
          )}
        </div>
        <div className={cx("grid gap-2 sm:gap-3", tileGridFor(question.options.map((o) => o.text)))}>
          {question.options.map((o, i) => (
            <AnswerTile
              key={o.id}
              position={i}
              text={o.text}
              disabled={locked || left <= 0}
              state={!locked ? "idle" : picked === o.id ? "picked" : "dim"}
              onClick={() => submit(o.id)}
              size={tileSize}
            />
          ))}
        </div>
        {answer.isError && answer.error instanceof ApiError && answer.error.code === "NETWORK" && (
          <p role="alert" className="text-center text-sm text-[#FFE1D8]">Connection problem. Tap your answer again.</p>
        )}
      </div>
    </PlayShell>
  );
}

/** Shown when the timer ends: correct or not, points, the right answer. Moves on after 3 s. */
function Reveal({ code, state }: { code: string; state: RevealState }) {
  const qc = useQueryClient();
  const next = useNext(code);
  const moved = useRef(false);
  const goNext = () => {
    if (moved.current) return;
    moved.current = true;
    next.mutate(undefined, {
      onSuccess: (s) => qc.setQueryData(keys.playState(code), s),
      onError: () => {
        moved.current = false;
        void qc.invalidateQueries({ queryKey: keys.playState(code) });
      },
    });
  };
  useEffect(() => {
    const t = setTimeout(goNext, 3000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rightText = state.question.options.find((o) => o.id === state.correctOptionId)?.text;
  const title = state.correct ? "Correct" : state.pickedOptionId === null ? "Time's up" : "Incorrect";
  return (
    <div
      role="status"
      className={cx(
        "flex min-h-dvh flex-col items-center justify-center gap-5 px-4 text-center text-white",
        state.correct ? "bg-ok" : "bg-bad",
      )}
    >
      <p className="font-display text-4xl font-extrabold drop-shadow-[0_3px_0_rgba(0,0,0,0.2)] sm:text-6xl">{title}</p>
      <div className="grid size-16 place-items-center rounded-full bg-white/95 text-4xl font-black shadow-[0_4px_0_rgba(0,0,0,0.15)]" aria-hidden="true">
        <span className={state.correct ? "text-ok" : "text-bad"}>{state.correct ? "✓" : "✕"}</span>
      </div>
      {state.correct && state.streak > 1 && (
        <p className="rounded-full bg-black/20 px-4 py-1.5 text-sm font-bold">Answer streak 🔥 {state.streak}</p>
      )}
      <p className="min-w-48 rounded-[var(--radius-game)] bg-game-night px-8 py-3 font-display text-3xl font-extrabold tabular-nums shadow-[0_4px_0_rgba(0,0,0,0.25)]">
        + {state.points}
      </p>
      {!state.correct && rightText && (
        <p className="max-w-md text-lg">
          The answer was <strong>{rightText}</strong>
        </p>
      )}
      <p className="font-semibold text-white/85">Score: {state.score.toLocaleString()}</p>
      <Button variant="light" onClick={goNext} disabled={next.isPending} className="text-ink">
        {state.last ? "See my score" : "Next question"}
      </Button>
    </div>
  );
}

function Finished({ code, state, title }: { code: string; state: Extract<PlayState, { state: "finished" }>; title: string }) {
  const qc = useQueryClient();
  // Rank changes while others are still playing: refresh it every few seconds.
  useEffect(() => {
    const t = setInterval(() => qc.invalidateQueries({ queryKey: keys.playState(code) }), 3000);
    return () => clearInterval(t);
  }, [qc, code]);
  return (
    <PlayShell>
      <div className="flex flex-1 items-center justify-center px-4 pb-16">
        <div className="game-card w-full max-w-sm p-8 text-center">
          <img src="/icon-512.png" alt="" className="mx-auto size-12" />
          <h1 className="mt-4 text-2xl font-bold">Well done!</h1>
          <p className="text-sm text-muted">{title}</p>
          <p className="mt-4 font-display text-5xl font-extrabold text-brand tabular-nums">{state.score.toLocaleString()}</p>
          <p className="mt-1 font-semibold">{state.correctCount} / {state.total} correct</p>
          <p className="press-3d mt-5 rounded-[var(--radius-game)] bg-purple px-4 py-3 font-bold text-white">
            {state.rank === 1 ? "🏆 " : ""}You're #{state.rank} of {state.playersCount}
          </p>
        </div>
      </div>
    </PlayShell>
  );
}
