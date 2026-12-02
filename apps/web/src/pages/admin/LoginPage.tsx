import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { useLogin, useMe } from "../../api/hooks";
import { ShapeRow } from "../../components/game";
import { Button, GameCard, GameField, Logo } from "../../components/ui";

export function LoginPage() {
  const me = useMe();
  const login = useLogin();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get("next")?.startsWith("/admin") ? params.get("next")! : "/admin";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  if (me.data) return <Navigate to={next} replace />;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate({ email, password }, { onSuccess: () => navigate(next, { replace: true }) });
  };

  return (
    <div className="bg-game flex min-h-dvh flex-col items-center justify-center px-4 py-10 text-white">
      <Logo tone="dark" className="h-9 sm:h-11" />
      <p className="mt-3 text-xs font-bold tracking-[0.25em] text-white/80 uppercase">Trainer area</p>

      <GameCard className="mt-8 w-full max-w-sm">
        <ShapeRow className="mb-4" />
        <h1 className="text-center text-2xl font-extrabold">Trainer sign in</h1>
        <p className="mt-1 text-center text-sm font-medium text-muted">Create and run quizzes for your AI Accelerator class.</p>
        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <GameField
            label="Email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <GameField
            label="Password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {login.isError && (
            <p role="alert" className="rounded-[var(--radius-game)] bg-bad px-3 py-2.5 text-sm font-bold text-white">
              {login.error.message}
            </p>
          )}
          <Button type="submit" variant="dark" size="lg" className="w-full text-lg" disabled={login.isPending}>
            {login.isPending ? "Signing in…" : "Sign in"}
          </Button>
        </form>
      </GameCard>

      <p className="mt-8 text-sm text-white/80">
        Student?{" "}
        <Link className="font-bold underline underline-offset-4 hover:text-white" to="/">
          Join a quiz
        </Link>
      </p>
    </div>
  );
}
