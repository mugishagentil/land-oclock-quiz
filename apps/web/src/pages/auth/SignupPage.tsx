import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { LIMITS, signupBodySchema } from "@loc/shared";
import { useAuthConfig, useGoogleSignIn, useMe, useSignup } from "../../api/hooks";
import { AuthLayout, cardLink, ErrorBox, footerLink, GoogleButton, NoticeBox, OrDivider } from "../../components/auth";
import { Button, GameField, Spinner } from "../../components/ui";
import { homeFor } from "./LoginPage";

export function SignupPage() {
  const me = useMe();
  const config = useAuthConfig();
  const signup = useSignup();
  const google = useGoogleSignIn();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get("next");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [website, setWebsite] = useState(""); // honeypot: hidden from people
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (me.data) return <Navigate to={homeFor(me.data, next)} replace />;
  if (config.isPending) {
    return <div className="bg-game grid min-h-dvh place-items-center"><Spinner /></div>;
  }

  const done = (user: { role: "ADMIN" | "TRAINER" } | null) =>
    user ? navigate(homeFor(user, next), { replace: true }) : setPending(true);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = signupBodySchema.safeParse({ name, email, password, website });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check the fields.");
    signup.mutate(parsed.data, { onSuccess: (d) => done(d.user), onError: (err) => setError(err.message) });
  };

  const footer = (
    <>
      Already have an account?{" "}
      <Link className={footerLink} to={`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`}>
        Sign in
      </Link>
    </>
  );

  if (pending) {
    return (
      <AuthLayout title="Thanks for signing up!" footer={footer}>
        <NoticeBox tone="info">Your account is waiting for approval by the Land O'clock team. We'll email you as soon as it's ready.</NoticeBox>
      </AuthLayout>
    );
  }
  if (config.data && !config.data.signupsEnabled) {
    return (
      <AuthLayout title="Sign-ups are closed" subtitle="New accounts can't be created right now. Please check back later." footer={footer}>
        <Link to="/" className={cardLink}>Back to the join page</Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Create your account" subtitle="Make your own quizzes and play them with anyone." footer={footer}>
      {config.data?.googleEnabled && config.data.googleClientId && (
        <>
          <GoogleButton
            clientId={config.data.googleClientId}
            text="signup_with"
            onCredential={(c) => google.mutate(c, { onSuccess: (d) => done(d.user), onError: (err) => setError(err.message) })}
          />
          {google.isPending && <p className="mt-2 text-center text-sm font-semibold text-muted">Signing in with Google…</p>}
          <OrDivider />
        </>
      )}
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <GameField label="Your name" autoComplete="name" required maxLength={LIMITS.nameMax} value={name} onChange={(e) => setName(e.target.value)} />
        <GameField label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <GameField
          label={`Password (at least ${LIMITS.passwordMin} characters)`}
          type="password"
          autoComplete="new-password"
          required
          minLength={LIMITS.passwordMin}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {/* Hidden from people (and screen readers); bots tend to fill it in. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label>
            Website
            <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </label>
        </div>
        {error && <ErrorBox>{error}</ErrorBox>}
        <Button type="submit" size="lg" className="w-full text-lg" disabled={signup.isPending}>
          {signup.isPending ? "Creating account…" : "Create account"}
        </Button>
        <p className="text-center text-xs font-medium text-muted">
          By creating an account you agree to the <Link to="/terms" className={cardLink}>terms</Link> and{" "}
          <Link to="/privacy" className={cardLink}>privacy policy</Link>.
        </p>
      </form>
    </AuthLayout>
  );
}
