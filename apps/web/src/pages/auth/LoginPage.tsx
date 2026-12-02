import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import type { User } from "@loc/shared";
import { useAuthConfig, useGoogleSignIn, useLogin, useMe } from "../../api/hooks";
import { AuthLayout, cardLink, ErrorBox, footerLink, GoogleButton, NoticeBox, OrDivider } from "../../components/auth";
import { Button, GameField } from "../../components/ui";

/** Where to go after signing in: a safe ?next= path, else the admin console or the dashboard. */
export function homeFor(user: Pick<User, "role">, next?: string | null) {
  if (next && next.startsWith("/") && !next.startsWith("//") && (next.startsWith("/dashboard") || next.startsWith("/admin"))) {
    return next;
  }
  return user.role === "ADMIN" ? "/admin" : "/dashboard";
}

export function LoginPage() {
  const me = useMe();
  const config = useAuthConfig();
  const login = useLogin();
  const google = useGoogleSignIn();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get("next");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);

  if (me.data) return <Navigate to={homeFor(me.data, next)} replace />;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate({ email, password }, { onSuccess: (d) => navigate(homeFor(d.user, next), { replace: true }) });
  };
  const onGoogle = (credential: string) =>
    google.mutate(credential, {
      onSuccess: (d) => (d.user ? navigate(homeFor(d.user, next), { replace: true }) : setPending(true)),
    });

  const error = login.error ?? google.error;
  return (
    <AuthLayout
      title="Sign in"
      subtitle="Create quizzes and run them with your class."
      footer={
        <>
          New here?{" "}
          <Link className={footerLink} to={`/signup${next ? `?next=${encodeURIComponent(next)}` : ""}`}>
            Create an account
          </Link>
          <span className="mx-2 text-white/50">·</span>
          Student?{" "}
          <Link className={footerLink} to="/">
            Join a quiz
          </Link>
        </>
      }
    >
      {pending && <NoticeBox tone="info">Your account is waiting for approval. We'll email you when it's ready.</NoticeBox>}
      {config.data?.googleEnabled && config.data.googleClientId && (
        <>
          <GoogleButton clientId={config.data.googleClientId} onCredential={onGoogle} text="signin_with" />
          {google.isPending && <p className="mt-2 text-center text-sm font-semibold text-muted">Signing in with Google…</p>}
          <OrDivider />
        </>
      )}
      <form onSubmit={onSubmit} className="space-y-4">
        <GameField label="Email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <GameField label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <p className="-mt-1 text-right text-sm">
          <Link to={`/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ""}`} className={cardLink}>
            Forgot password?
          </Link>
        </p>
        {error && <ErrorBox>{error.message}</ErrorBox>}
        <Button type="submit" variant="dark" size="lg" className="w-full text-lg" disabled={login.isPending}>
          {login.isPending ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </AuthLayout>
  );
}
