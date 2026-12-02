import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { LIMITS, TILE_SHAPES, TIMER_CHOICES, type QuizContentBody, type QuizDetail } from "@loc/shared";
import { ApiError } from "../../api/client";
import { useAuthConfig, useCreateDraft, useDuplicateQuiz, useMe, usePublishQuiz, useQuiz, useSaveContent } from "../../api/hooks";
import { AnswerTile, Countdown, Shape, ShapeRow, tileGridFor, tileSizeFor } from "../../components/game";
import { useToast } from "../../components/toast";
import { Button, cx, GameCard, PageTitle, Spinner } from "../../components/ui";
import { IMPORT_KEY } from "./UploadQuizPage";

/* ---------- builder state ---------- */

type Answers = [string, string, string, string];
type BQ = { key: string; text: string; options: Answers; correct: number; timeLimitSec: number };
type Draft = { title: string; defaultTimeLimitSec: number; questions: BQ[] };

let seq = 0;
const newKey = () => `q${Date.now().toString(36)}${(seq++).toString(36)}`;
const blankQuestion = (timeLimitSec: number): BQ => ({ key: newKey(), text: "", options: ["", "", "", ""], correct: -1, timeLimitSec });
const pad = (opts: string[]): Answers => [opts[0] ?? "", opts[1] ?? "", opts[2] ?? "", opts[3] ?? ""];

function fromRows(rows: Array<{ text: string; options: string[]; correctIndex: number; timeLimitSec: number }>): BQ[] {
  return rows.map((r) => ({ key: newKey(), text: r.text, options: pad(r.options), correct: r.correctIndex, timeLimitSec: r.timeLimitSec }));
}

function fromDetail(q: QuizDetail): Draft {
  return {
    title: q.title,
    defaultTimeLimitSec: q.defaultTimeLimitSec,
    questions: q.questions.map((qq) => ({
      key: newKey(),
      text: qq.text,
      options: pad(qq.options.map((o) => o.text)),
      correct: qq.options.findIndex((o) => o.isCorrect),
      timeLimitSec: qq.timeLimitSec,
    })),
  };
}

/** What the API stores: empty answer boxes are dropped and the correct answer is re-pointed. */
function toBody(d: Draft): QuizContentBody {
  return {
    title: d.title.trim().slice(0, LIMITS.titleMax),
    defaultTimeLimitSec: d.defaultTimeLimitSec,
    questions: d.questions.map((q) => {
      const kept = q.options.map((text, i) => ({ text: text.trim(), i })).filter((o) => o.text);
      return {
        text: q.text.trim(),
        options: kept.map((o) => o.text),
        correctIndex: kept.findIndex((o) => o.i === q.correct),
        timeLimitSec: q.timeLimitSec,
      };
    }),
  };
}

/** Same rules as the server (plus duplicate answers, like the upload check). */
function problemsOf(q: BQ): string[] {
  const p: string[] = [];
  const filled = q.options.map((o) => o.trim()).filter(Boolean);
  if (!q.text.trim()) p.push("Write the question");
  if (filled.length < LIMITS.minAnswers) p.push("Add at least 2 answers");
  if (new Set(filled.map((o) => o.toLowerCase())).size !== filled.length) p.push("Two answers are the same");
  if (q.correct < 0 || !q.options[q.correct]?.trim()) p.push("Pick the correct answer");
  return p;
}

const isEmpty = (d: Draft) => !d.title.trim() && d.questions.every((q) => !q.text.trim() && q.options.every((o) => !o.trim()));

function readJson<T>(storage: Storage, key: string): T | null {
  try {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function writeJson(storage: Storage, key: string, value: unknown) {
  try {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode / full: the server copy is what counts */
  }
}

/* ---------- page ---------- */

/** /dashboard/quizzes/new/blank (new) and /dashboard/quizzes/:id/edit (existing). */
export function QuizBuilderPage() {
  const params = useParams();
  const id = params.id;
  // A brand-new draft that just got its id keeps the same builder (no reload, nothing lost).
  const fresh = (useLocation().state as { fresh?: string } | null)?.fresh;
  const quiz = useQuiz(id && id !== fresh ? id : "");
  if (!id || id === fresh) return <Builder key="new" initialId={null} />;
  if (quiz.isPending) return <div className="grid place-items-center py-16"><Spinner /></div>;
  if (quiz.isError) {
    return (
      <GameCard>
        <h1 className="text-xl font-extrabold">Quiz not found</h1>
        <Link to="/dashboard" className="mt-3 inline-block font-bold text-purple underline underline-offset-4">Back to my quizzes</Link>
      </GameCard>
    );
  }
  if (!quiz.data.editable) return <Locked quiz={quiz.data} />;
  return <Builder key={id} initialId={id} existing={quiz.data} />;
}

/** People already played: questions are locked; offer an editable copy. */
function Locked({ quiz }: { quiz: QuizDetail }) {
  const duplicate = useDuplicateQuiz(quiz.id);
  const navigate = useNavigate();
  const toast = useToast();
  return (
    <>
      <PageTitle title={quiz.title} back={{ to: `/dashboard/quizzes/${quiz.id}`, label: "Quiz details" }} />
      <GameCard className="max-w-xl">
        <h2 className="text-xl font-extrabold">This quiz's questions are locked</h2>
        <p className="mt-2 font-medium text-muted">
          {quiz.playerCount} {quiz.playerCount === 1 ? "person has" : "people have"} played it, so changing the questions would mix up their results.
          Make a copy to edit: it gets a new code, and the results here stay as they are.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button
            disabled={duplicate.isPending}
            onClick={() =>
              duplicate.mutate(undefined, {
                onSuccess: (c) => {
                  toast("Copy created");
                  navigate(`/dashboard/quizzes/${c.id}/edit`);
                },
                onError: (e) => toast(e.message, "error"),
              })
            }
          >
            {duplicate.isPending ? "Copying…" : "Duplicate and edit"}
          </Button>
          <Link to={`/dashboard/quizzes/${quiz.id}`} className="press-3d inline-flex min-h-11 items-center rounded-[var(--radius-game)] border-2 border-line bg-white px-5 text-sm font-bold text-ink hover:bg-lavender-2">
            Back to details
          </Link>
        </div>
      </GameCard>
    </>
  );
}

type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

function Builder({ initialId, existing }: { initialId: string | null; existing?: QuizDetail }) {
  const navigate = useNavigate();
  const toast = useToast();
  const me = useMe();
  const config = useAuthConfig();
  const [search] = useSearchParams();
  const [quizId, setQuizId] = useState<string | null>(initialId);
  const backupKey = `loc_builder_${initialId ?? "new"}`;
  const defaultTimer = existing?.defaultTimeLimitSec ?? config.data?.defaultTimeLimitSec ?? LIMITS.defaultTimeSec;

  const [restored, setRestored] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => {
    if (!initialId && search.get("import") === "1") {
      const imp = readJson<{ title: string; questions: Parameters<typeof fromRows>[0] }>(sessionStorage, IMPORT_KEY);
      writeJson(sessionStorage, IMPORT_KEY, null);
      if (imp?.questions.length) return { title: imp.title, defaultTimeLimitSec: defaultTimer, questions: fromRows(imp.questions) };
    }
    if (!initialId) {
      const backup = readJson<Draft>(localStorage, backupKey);
      if (backup && !isEmpty(backup)) {
        queueMicrotask(() => setRestored(true));
        return backup;
      }
    }
    if (existing) return fromDetail(existing);
    return { title: "", defaultTimeLimitSec: defaultTimer, questions: [blankQuestion(defaultTimer)] };
  });
  const [save, setSave] = useState<SaveState>(() => (!initialId && !isEmpty(draft) ? "dirty" : "idle"));
  const [showProblems, setShowProblems] = useState(false);
  const [serverProblems, setServerProblems] = useState<string[]>([]);
  const [preview, setPreview] = useState<number | null>(null);

  const createDraft = useCreateDraft();
  const saveContent = useSaveContent(quizId ?? "");
  const publish = usePublishQuiz();

  /* ----- editing ----- */
  const edit = useCallback((fn: (d: Draft) => Draft) => {
    setDraft((d) => fn(d));
    setSave("dirty");
    setServerProblems([]);
  }, []);
  const setQ = (i: number, patch: Partial<BQ>) => edit((d) => ({ ...d, questions: d.questions.map((q, j) => (j === i ? { ...q, ...patch } : q)) }));
  const focusLater = (selector: string) => setTimeout(() => document.querySelector<HTMLElement>(selector)?.focus(), 30);

  const addQuestion = (after?: number) => {
    if (draft.questions.length >= LIMITS.maxQuestions) return toast(`A quiz can have up to ${LIMITS.maxQuestions} questions`, "error");
    const q = blankQuestion(draft.defaultTimeLimitSec);
    edit((d) => {
      const qs = d.questions.slice();
      qs.splice(after === undefined ? qs.length : after + 1, 0, q);
      return { ...d, questions: qs };
    });
    focusLater(`[data-q="${q.key}"] textarea`);
  };
  const duplicateQ = (i: number) =>
    edit((d) => {
      const qs = d.questions.slice();
      qs.splice(i + 1, 0, { ...d.questions[i]!, key: newKey(), options: [...d.questions[i]!.options] as Answers });
      return { ...d, questions: qs };
    });
  const move = (i: number, by: -1 | 1) =>
    edit((d) => {
      const j = i + by;
      if (j < 0 || j >= d.questions.length) return d;
      const qs = d.questions.slice();
      [qs[i], qs[j]] = [qs[j]!, qs[i]!];
      return { ...d, questions: qs };
    });
  const remove = (i: number) => edit((d) => ({ ...d, questions: d.questions.length > 1 ? d.questions.filter((_, j) => j !== i) : [blankQuestion(d.defaultTimeLimitSec)] }));
  const applyTimerToAll = () => {
    edit((d) => ({ ...d, questions: d.questions.map((q) => ({ ...q, timeLimitSec: d.defaultTimeLimitSec })) }));
    toast(`Every question now has ${draft.defaultTimeLimitSec} seconds`);
  };

  /* ----- saving ----- */
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const saving = useRef<Promise<string | null> | null>(null);

  /** Saves the current draft; returns the quiz id (creating the draft the first time). */
  const saveNow = useCallback(async (): Promise<string | null> => {
    if (saving.current) await saving.current.catch(() => null);
    const body = toBody(draftRef.current);
    const snapshot = draftRef.current;
    const run = (async () => {
      setSave("saving");
      try {
        let id = quizId;
        if (!id) {
          id = (await createDraft.mutateAsync(body)).id;
          setQuizId(id);
          writeJson(localStorage, "loc_builder_new", null);
          navigate(`/dashboard/quizzes/${id}/edit`, { replace: true, state: { fresh: id } });
        } else {
          await saveContent.mutateAsync(body);
        }
        setSave((s) => (draftRef.current === snapshot ? "saved" : s === "saving" ? "dirty" : s));
        return id;
      } catch (e) {
        setSave("error");
        if (e instanceof ApiError && e.code !== "NETWORK") toast(e.message, "error");
        return null;
      }
    })();
    saving.current = run;
    try {
      return await run;
    } finally {
      if (saving.current === run) saving.current = null;
    }
  }, [quizId, createDraft, saveContent, navigate, toast]);

  // Autosave a few seconds after the last change, and keep a browser copy in case the tab closes.
  useEffect(() => {
    if (save !== "dirty") return;
    if (!quizId) writeJson(localStorage, backupKey, draft);
    if (!quizId && isEmpty(draft)) return;
    const t = setTimeout(() => void saveNow(), 3000);
    return () => clearTimeout(t);
  }, [draft, save, quizId, backupKey, saveNow]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (save !== "dirty" && save !== "saving" && save !== "error") return;
    const onBefore = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBefore);
    return () => window.removeEventListener("beforeunload", onBefore);
  }, [save]);

  // Ctrl/⌘ + Enter adds a question.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        addQuestion();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  /* ----- publishing ----- */
  const problems = useMemo(() => draft.questions.map(problemsOf), [draft.questions]);
  const badCount = problems.filter((p) => p.length).length;
  const status = existing?.status ?? "DRAFT";
  const isLive = status !== "DRAFT";
  const verified = !!me.data?.emailVerified;

  const onPublish = async () => {
    setShowProblems(true);
    if (!draft.title.trim()) {
      toast("Give your quiz a title first", "error");
      return focusLater("#quiz-title");
    }
    if (badCount) {
      const first = problems.findIndex((p) => p.length);
      document.querySelector(`[data-q="${draft.questions[first]!.key}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return toast(`${badCount} ${badCount === 1 ? "question needs" : "questions need"} fixing`, "error");
    }
    const id = await saveNow();
    if (!id) return;
    if (isLive) {
      toast("Changes saved");
      return navigate(`/dashboard/quizzes/${id}`);
    }
    publish.mutate(id, {
      onSuccess: () => {
        toast("Published! Share the code with your players.");
        navigate(`/dashboard/quizzes/${id}`);
      },
      onError: (e) => {
        if (e instanceof ApiError && Array.isArray(e.details)) setServerProblems(e.details as string[]);
        toast(e.message, "error");
      },
    });
  };

  const saveLabel =
    save === "saving" ? "Saving…" : save === "saved" ? "All changes saved ✓" : save === "error" ? "Couldn't save" : save === "dirty" ? "Unsaved changes" : quizId ? "Saved" : "Not saved yet";

  return (
    <div className="pb-28">
      <PageTitle
        title={quizId ? "Edit quiz" : "New quiz"}
        subtitle={isLive ? "This quiz is open, but nobody has played yet, so you can still change it." : "Your work saves as you type. Players can't see it until you publish."}
        back={quizId ? { to: `/dashboard/quizzes/${quizId}`, label: "Quiz details" } : { to: "/dashboard/quizzes/new", label: "Create quiz" }}
      />

      {restored && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-[var(--radius-game)] bg-purple px-4 py-3 text-sm font-bold text-white">
          We brought back the quiz you were working on.
          <button
            type="button"
            className="underline underline-offset-4"
            onClick={() => {
              writeJson(localStorage, backupKey, null);
              setDraft({ title: "", defaultTimeLimitSec: defaultTimer, questions: [blankQuestion(defaultTimer)] });
              setSave("idle");
              setRestored(false);
            }}
          >
            Start fresh instead
          </button>
        </div>
      )}

      <GameCard className="grid gap-5 md:grid-cols-[1fr_auto] md:items-end">
        <div>
          <label htmlFor="quiz-title" className="text-sm font-bold">Quiz title</label>
          <input
            id="quiz-title"
            value={draft.title}
            maxLength={LIMITS.titleMax}
            onChange={(e) => edit((d) => ({ ...d, title: e.target.value }))}
            placeholder="AI Accelerator – Week 3"
            className={cx(
              "mt-1.5 block w-full rounded-[var(--radius-game)] border-2 bg-white px-3.5 py-3 text-lg font-bold text-ink placeholder:font-medium placeholder:text-muted focus:border-ink focus:outline-none",
              showProblems && !draft.title.trim() ? "border-bad" : "border-line",
            )}
          />
        </div>
        <fieldset>
          <legend className="text-sm font-bold">Timer for new questions</legend>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {[10, 20, 30, 60].map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={draft.defaultTimeLimitSec === s}
                onClick={() => edit((d) => ({ ...d, defaultTimeLimitSec: s }))}
                className={cx(
                  "min-h-11 rounded-[var(--radius-game)] px-3.5 text-sm font-bold tabular-nums",
                  draft.defaultTimeLimitSec === s ? "press-3d bg-ink text-white" : "border-2 border-line bg-white text-ink hover:bg-lavender-2",
                )}
              >
                {s}s
              </button>
            ))}
            <Button type="button" variant="light" className="border-2 border-line" onClick={applyTimerToAll}>
              Apply to all
            </Button>
          </div>
        </fieldset>
      </GameCard>

      {serverProblems.length > 0 && (
        <div role="alert" className="mt-4 rounded-[var(--radius-game)] bg-bad px-4 py-3 text-sm font-bold text-white">
          Fix these before publishing:
          <ul className="mt-1 list-disc pl-5 font-semibold">
            {serverProblems.map((p) => <li key={p}>{p}</li>)}
          </ul>
        </div>
      )}

      <ol className="mt-4 grid gap-4">
        {draft.questions.map((q, i) => (
          <QuestionCard
            key={q.key}
            q={q}
            index={i}
            count={draft.questions.length}
            problems={showProblems ? problems[i]! : []}
            onChange={(patch) => setQ(i, patch)}
            onDuplicate={() => duplicateQ(i)}
            onMove={(by) => move(i, by)}
            onRemove={() => remove(i)}
            onPreview={() => setPreview(i)}
            onAddAfter={() => addQuestion(i)}
          />
        ))}
      </ol>

      <div className="mt-4 flex justify-center">
        <Button size="lg" variant="light" className="border-2 border-dashed border-periwinkle-2 px-10" onClick={() => addQuestion()}>
          + Add question
        </Button>
      </div>
      <p className="mt-3 text-center text-xs font-semibold text-white/70">Tip: Ctrl/⌘ + Enter adds a question · Enter in an answer jumps to the next one</p>

      {preview !== null && draft.questions[preview] && <Preview q={draft.questions[preview]!} onClose={() => setPreview(null)} />}

      {/* Sticky action bar */}
      <div className="fixed inset-x-0 bottom-0 z-20 bg-ink/95 shadow-[0_-3px_0_rgba(0,0,0,0.2)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
          <div className="mr-auto text-sm font-semibold text-white/85">
            <span className="font-bold text-white tabular-nums">{draft.questions.length}</span> {draft.questions.length === 1 ? "question" : "questions"}
            {badCount > 0 && <span className="text-[#FFC9B8]"> · {badCount} to finish</span>}
            <span className="block text-xs text-white/70" role="status" aria-live="polite">{saveLabel}</span>
          </div>
          <Button variant="light" disabled={save === "saving" || (!quizId && isEmpty(draft))} onClick={() => void saveNow()}>
            {save === "error" ? "Try again" : "Save draft"}
          </Button>
          <Button
            size="lg"
            disabled={save === "saving" || publish.isPending || (!isLive && !verified)}
            title={!isLive && !verified ? "Confirm your email to publish" : undefined}
            onClick={() => void onPublish()}
          >
            {publish.isPending ? "Publishing…" : isLive ? "Save changes" : "Publish ▶"}
          </Button>
        </div>
        {!isLive && !verified && (
          <p className="mx-auto max-w-6xl px-4 pb-3 text-xs font-semibold text-[#FFC9B8] sm:px-6">Confirm your email to publish. Your draft is saved either way.</p>
        )}
      </div>
    </div>
  );
}

/* ---------- one question ---------- */

const TILE_BG = ["bg-tile-1", "bg-tile-2", "bg-tile-3", "bg-tile-4"] as const;
const SHAPE_NAME = ["Triangle", "Diamond", "Circle", "Square"] as const;
const iconBtn =
  "grid size-10 place-items-center rounded-[var(--radius-game)] text-muted hover:bg-lavender-2 hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent";

function QuestionCard({
  q,
  index,
  count,
  problems,
  onChange,
  onDuplicate,
  onMove,
  onRemove,
  onPreview,
  onAddAfter,
}: {
  q: BQ;
  index: number;
  count: number;
  problems: string[];
  onChange: (patch: Partial<BQ>) => void;
  onDuplicate: () => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
  onPreview: () => void;
  onAddAfter: () => void;
}) {
  const uid = useId();
  const [menu, setMenu] = useState(false);
  const setAnswer = (i: number, text: string) => onChange({ options: q.options.map((o, j) => (j === i ? text : o)) as Answers });
  const onAnswerKey = (i: number) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    if (i < 3) document.getElementById(`${uid}-a${i + 1}`)?.focus();
    else onAddAfter();
  };
  const actions = (
    <>
      <button type="button" className={iconBtn} onClick={onPreview} aria-label={`Preview question ${index + 1}`} title="Preview as student">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>
      </button>
      <button type="button" className={iconBtn} onClick={onDuplicate} aria-label={`Duplicate question ${index + 1}`} title="Duplicate">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="1" /><path d="M4 16V5a1 1 0 0 1 1-1h11" /></svg>
      </button>
      <button type="button" className={iconBtn} onClick={() => onMove(-1)} disabled={index === 0} aria-label={`Move question ${index + 1} up`} title="Move up">↑</button>
      <button type="button" className={iconBtn} onClick={() => onMove(1)} disabled={index === count - 1} aria-label={`Move question ${index + 1} down`} title="Move down">↓</button>
      <button type="button" className={cx(iconBtn, "hover:text-bad")} onClick={onRemove} aria-label={`Remove question ${index + 1}`} title="Remove">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
    </>
  );

  return (
    <li data-q={q.key} className={cx("game-card p-4 sm:p-5", problems.length > 0 && "shadow-[inset_6px_0_0_var(--color-bad),0_4px_0_rgb(0_0_0/0.12)]")}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg font-extrabold">Question {index + 1}</h2>
        <label className="sr-only" htmlFor={`${uid}-t`}>Timer for question {index + 1}</label>
        <select
          id={`${uid}-t`}
          value={q.timeLimitSec}
          onChange={(e) => onChange({ timeLimitSec: Number(e.target.value) })}
          className="min-h-10 rounded-full bg-game-night px-3 text-sm font-bold text-white tabular-nums focus:outline-none"
        >
          {(TIMER_CHOICES as readonly number[]).includes(q.timeLimitSec) ? null : <option value={q.timeLimitSec}>⏱ {q.timeLimitSec}s</option>}
          {TIMER_CHOICES.map((s) => <option key={s} value={s}>⏱ {s}s</option>)}
        </select>
        <div className="hidden items-center sm:flex">{actions}</div>
        <div className="relative sm:hidden">
          <button type="button" className={iconBtn} aria-expanded={menu} aria-label={`More actions for question ${index + 1}`} onClick={() => setMenu((m) => !m)}>⋯</button>
          {menu && (
            <div className="game-card absolute top-11 right-0 z-10 flex p-1" onClick={() => setMenu(false)}>
              {actions}
            </div>
          )}
        </div>
      </div>

      <label htmlFor={`${uid}-q`} className="sr-only">Question {index + 1} text</label>
      <textarea
        id={`${uid}-q`}
        rows={2}
        value={q.text}
        maxLength={LIMITS.questionMax}
        onChange={(e) => onChange({ text: e.target.value })}
        placeholder="Type your question"
        className="mt-3 block w-full resize-y rounded-[var(--radius-game)] border-2 border-line bg-white px-3.5 py-3 text-lg font-bold text-ink placeholder:font-medium placeholder:text-muted focus:border-ink focus:outline-none"
      />
      <p className="mt-1 text-right text-xs font-semibold text-muted tabular-nums">{q.text.length}/{LIMITS.questionMax}</p>

      <fieldset className="mt-2 grid gap-2 sm:grid-cols-2">
        <legend className="sr-only">Answers for question {index + 1}. Pick the correct one.</legend>
        {q.options.map((text, i) => {
          const correct = q.correct === i;
          return (
            <div
              key={i}
              className={cx(
                "flex items-stretch overflow-hidden rounded-[var(--radius-game)] border-2 bg-white",
                correct ? "border-ok ring-2 ring-ok" : "border-line focus-within:border-ink",
              )}
            >
              <span className={cx("grid w-11 flex-none place-items-center text-white", TILE_BG[i])} aria-hidden="true">
                <Shape shape={TILE_SHAPES[i]!} className="size-5" />
              </span>
              <label htmlFor={`${uid}-a${i}`} className="sr-only">{SHAPE_NAME[i]} answer{i >= 2 ? " (optional)" : ""}</label>
              <input
                id={`${uid}-a${i}`}
                value={text}
                maxLength={LIMITS.answerMax}
                onChange={(e) => setAnswer(i, e.target.value)}
                onKeyDown={onAnswerKey(i)}
                placeholder={i < 2 ? `Answer ${i + 1}` : `Answer ${i + 1} (optional)`}
                className="min-w-0 flex-1 px-3 py-3 font-semibold text-ink placeholder:font-medium placeholder:text-muted focus:outline-none"
              />
              <button
                type="button"
                role="radio"
                aria-checked={correct}
                aria-label={`Mark ${SHAPE_NAME[i]} as the correct answer`}
                onClick={() => onChange({ correct: i })}
                className={cx("flex flex-none items-center gap-1.5 px-3 text-xs font-bold", correct ? "bg-ok text-white" : "text-muted hover:bg-lavender-2 hover:text-ink")}
              >
                <span className={cx("grid size-6 place-items-center rounded-full border-2", correct ? "border-white bg-white text-ok" : "border-current")} aria-hidden="true">
                  {correct ? "✓" : ""}
                </span>
                <span className="hidden sm:inline">{correct ? "Correct" : "Correct?"}</span>
              </button>
            </div>
          );
        })}
      </fieldset>

      {problems.length > 0 && (
        <p className="mt-3 rounded-[var(--radius-game)] bg-bad/10 px-3 py-2 text-sm font-bold text-bad">{problems.join(" · ")}</p>
      )}
    </li>
  );
}

/** The question the way a student sees it on a phone. Nothing is saved. */
function Preview({ q, onClose }: { q: BQ; onClose: () => void }) {
  const opts = q.options.filter((o) => o.trim());
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#1e1e2c]/80 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Student preview" className="bg-game flex max-h-full w-full max-w-sm flex-col gap-3 overflow-auto rounded-[var(--radius-game)] p-4 text-white shadow-2xl">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold tracking-widest uppercase">Student preview</span>
          <button type="button" onClick={onClose} className="rounded-[var(--radius-game)] bg-white/15 px-3 py-1.5 text-sm font-bold hover:bg-white/25" autoFocus>Close</button>
        </div>
        <p className="game-card px-4 py-4 text-center font-display text-xl font-bold">{q.text.trim() || <em className="text-muted">No question yet</em>}</p>
        <div className="flex justify-center"><Countdown leftMs={q.timeLimitSec * 1000} limitSec={q.timeLimitSec} className="size-16 text-[0.9rem]" /></div>
        {opts.length ? (
          <div className={cx("grid gap-2", tileGridFor(opts))}>
            {opts.map((o, i) => <AnswerTile key={i} position={q.options.indexOf(o)} text={o} disabled size={tileSizeFor(opts)} />)}
          </div>
        ) : (
          <ShapeRow />
        )}
      </div>
    </div>
  );
}
