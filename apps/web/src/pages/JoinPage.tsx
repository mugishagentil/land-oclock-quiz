import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { CODE_LENGTH, quizCodeSchema } from "@loc/shared";
import { Button, Logo } from "../components/ui";

/** Shared look for the student entry cards (join code, nickname). */
export const gameInput =
  "w-full rounded-[var(--radius-game)] border-2 border-line bg-white px-4 py-3.5 text-center font-display text-xl font-bold text-ink placeholder:font-semibold placeholder:text-muted focus:border-ink focus:outline-none";

export function JoinPage() {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = quizCodeSchema.safeParse(code);
    if (!parsed.success) return setError("That code doesn't look right. It has 6 letters or numbers.");
    navigate(`/q/${parsed.data}`);
  };

  return (
    <div className="bg-game flex min-h-dvh flex-col items-center justify-center px-4 py-10 text-white">
      <Logo tone="dark" className="h-9 sm:h-11" />
      <p className="mt-3 text-xs font-bold tracking-[0.25em] text-white/80 uppercase">AI Accelerator Quiz</p>

      <form onSubmit={onSubmit} noValidate className="game-card mt-8 w-full max-w-xs p-4">
        <label htmlFor="code" className="sr-only">Quiz code</label>
        <input
          id="code"
          value={code}
          onChange={(e) => {
            setCode(e.target.value.toUpperCase().replace(/\s/g, ""));
            setError(null);
          }}
          maxLength={CODE_LENGTH}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="Quiz code"
          aria-invalid={!!error}
          aria-describedby={error ? "code-error" : undefined}
          className={`${gameInput} tracking-[0.2em] placeholder:tracking-normal`}
        />
        <Button type="submit" variant="dark" size="lg" className="mt-3 w-full text-lg">
          Enter
        </Button>
        {error && (
          <p id="code-error" role="alert" className="mt-3 text-sm font-semibold text-bad">
            {error}
          </p>
        )}
      </form>

      <p className="mt-8 text-center text-sm font-semibold text-white/85">
        Make your own quiz?{" "}
        <Link to="/signup" className="font-bold text-white underline underline-offset-4 hover:text-white/90">Sign up free</Link>
        <span className="mx-2 text-white/50">·</span>
        <Link to="/login" className="font-bold text-white underline underline-offset-4 hover:text-white/90">Sign in</Link>
      </p>
    </div>
  );
}
