import { useRef, useState, type DragEvent } from "react";
import { useNavigate } from "react-router";
import { LIMITS, parseQuestions, SAMPLE_CSV, toCreateQuizBody, type ParseResult, type ParsedRow } from "@loc/shared";
import { useCreateQuiz, useMe } from "../../api/hooks";
import { MiniTile, ShapeRow } from "../../components/game";
import { useToast } from "../../components/toast";
import { Button, cx, GameCard, GameField, PageTitle, plural } from "../../components/ui";

function downloadText(text: string, name: string) {
  const url = URL.createObjectURL(new Blob(["﻿" + text], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Builder rows handed over by "Open in builder" (read once by QuizBuilderPage). */
export const IMPORT_KEY = "loc_builder_import";

export function UploadQuizPage() {
  const navigate = useNavigate();
  const me = useMe();
  const toast = useToast();
  const create = useCreateQuiz();
  const inputRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [result, setResult] = useState<ParseResult | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleFile = async (file?: File | null) => {
    if (!file) return;
    if (file.size > LIMITS.csvMaxBytes) return toast("That file is over 1 MB", "error");
    setFileName(file.name);
    if (!title) setTitle(file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").slice(0, LIMITS.titleMax));
    setResult(parseQuestions(await file.text()));
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void handleFile(e.dataTransfer.files[0]);
  };

  const ready = !!result && result.rows.length > 0 && result.errorCount === 0 && title.trim().length > 0;

  const verified = !!me.data?.emailVerified;
  const onCreate = () => {
    if (!result) return;
    // Without a confirmed email the quiz is saved as a draft; it can be published after confirming.
    create.mutate(
      { ...toCreateQuizBody(title.trim(), result), status: verified ? "OPEN" : "DRAFT" },
      {
        onSuccess: (q) => {
          if (!verified) toast("Saved as a draft. Confirm your email to publish it.");
          navigate(`/dashboard/quizzes/${q.id}`);
        },
        onError: (e) => toast(e.message, "error"),
      },
    );
  };

  const onOpenInBuilder = () => {
    if (!result) return;
    try {
      sessionStorage.setItem(
        IMPORT_KEY,
        JSON.stringify({
          title: title.trim(),
          questions: result.rows.map((r) => ({ text: r.text, options: r.options, correctIndex: r.correctIndex, timeLimitSec: r.timeLimitSec })),
        }),
      );
    } catch {
      return toast("Couldn't open the builder in this browser", "error");
    }
    navigate("/dashboard/quizzes/new/blank?import=1");
  };

  return (
    <div className="pb-24">
      <PageTitle title="Upload a quiz" subtitle="Upload your questions and check them before you share." back={{ to: "/dashboard/quizzes/new", label: "Create quiz" }} />

      <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <GameCard>
          <h2 className="text-lg font-extrabold"><span className="text-muted">1.</span> Name it</h2>
          <GameField
            label="Quiz title"
            className="mt-3"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={LIMITS.titleMax}
            placeholder="AI Accelerator – Week 3"
          />
        </GameCard>

        <GameCard>
          <h2 className="text-lg font-extrabold"><span className="text-muted">2.</span> Upload questions</h2>
          <div
            role="button"
            tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cx(
              "mt-3 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[var(--radius-game)] border-[3px] border-dashed px-4 py-7 text-center transition-colors",
              dragging ? "border-brand bg-brand-50" : "border-periwinkle-2 bg-lavender-2 hover:border-purple",
            )}
          >
            <ShapeRow />
            <strong className="font-display text-lg font-extrabold">{fileName ?? "Drop your CSV or .dat here"}</strong>
            <span className="press-3d mt-1 inline-flex min-h-10 items-center rounded-[var(--radius-game)] bg-white px-4 text-sm font-bold">
              {fileName ? "Choose another file" : "Choose file"}
            </span>
            <input
              ref={inputRef}
              type="file"
              accept=".csv,.dat,.txt,.tsv,text/csv,text/plain"
              className="sr-only"
              onChange={(e) => void handleFile(e.target.files?.[0])}
            />
          </div>
          <p className="mt-3 text-sm font-medium text-muted">
            Columns: <code className="font-semibold text-ink">question, answer1–answer4, correct, time</code>. <code className="font-semibold text-ink">correct</code> is the
            answer number (1–4); <code className="font-semibold text-ink">time</code> is seconds ({LIMITS.timeMinSec}–{LIMITS.timeMaxSec}, default{" "}
            {LIMITS.defaultTimeSec}).
          </p>
        </GameCard>
      </div>

      {result && <Preview result={result} />}

      {/* Sticky action bar */}
      <div className="fixed inset-x-0 bottom-0 z-20 bg-ink/95 shadow-[0_-3px_0_rgba(0,0,0,0.2)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <Button size="lg" disabled={!ready || create.isPending} onClick={onCreate}>
            {create.isPending ? "Creating…" : verified ? "Create quiz" : "Save as draft"}
          </Button>
          <Button variant="purple" disabled={!result || result.rows.length === 0} onClick={onOpenInBuilder}>
            Open in builder
          </Button>
          <Button variant="light" onClick={() => downloadText(SAMPLE_CSV, "sample-questions.csv")}>
            Download sample CSV
          </Button>
          <span className="text-sm font-semibold text-white/80">
            {!result
              ? "Upload a file to continue"
              : result.errorCount
                ? "Fix the red questions in your file, or open them in the builder"
                : !title.trim()
                  ? "Give your quiz a title"
                  : `${plural(result.rows.length, "question")} ready`}
          </span>
        </div>
      </div>
    </div>
  );
}

function Preview({ result }: { result: ParseResult }) {
  if (!result.rows.length) {
    return <GameCard className="mt-4 font-bold text-bad">No questions found in this file.</GameCard>;
  }
  return (
    <section className="mt-6">
      <div
        className={cx(
          "press-3d mb-3 inline-flex items-center gap-2 rounded-[var(--radius-game)] px-4 py-2 font-bold text-white",
          result.errorCount ? "bg-warn-600" : "bg-ok",
        )}
      >
        {result.errorCount
          ? `${result.errorCount} of ${result.rows.length} questions need fixing`
          : `${plural(result.rows.length, "question")} ready`}
      </div>
      <ol className="grid gap-3">
        {result.rows.map((r) => (
          <QuestionPreview key={r.line} row={r} />
        ))}
      </ol>
    </section>
  );
}

/** A question as students will see it, with the correct answer marked. */
function QuestionPreview({ row }: { row: ParsedRow }) {
  const bad = row.errors.length > 0;
  return (
    <li className={cx("game-card p-4 sm:p-5", bad && "shadow-[inset_6px_0_0_var(--color-bad),0_4px_0_rgb(0_0_0/0.12)]")}>
      <div className="flex items-start justify-between gap-3">
        <p className="font-bold">
          <span className="mr-2 text-sm text-muted">Line {row.line}</span>
          {row.text || <em className="text-muted">(no question)</em>}
        </p>
        <span className="flex-none rounded-full bg-game-night px-3 py-1 text-xs font-bold text-white tabular-nums">{row.timeLimitSec}s</span>
      </div>
      {row.options.length > 0 && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {row.options.map((o, i) => (
            <MiniTile key={i} position={i} text={o} correct={i === row.correctIndex} />
          ))}
        </div>
      )}
      {bad && (
        <p className="mt-3 rounded-[var(--radius-game)] bg-bad/10 px-3 py-2 text-sm font-bold text-bad">{row.errors.join(" · ")}</p>
      )}
    </li>
  );
}
