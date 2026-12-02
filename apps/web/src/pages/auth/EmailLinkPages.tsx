import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { LIMITS } from "@loc/shared";
import { useForgotPassword, useMe, useResetPassword, useVerifyEmail } from "../../api/hooks";
import { AuthLayout, cardLink, ErrorBox, footerLink, NoticeBox } from "../../components/auth";
import { Button, GameField, Spinner } from "../../components/ui";
import { homeFor } from "./LoginPage";

const backToSignIn = (
  <Link className={footerLink} to="/login">
    Back to sign in
  </Link>
);

/** /verify-email?token=… : opened from the confirmation email. */
export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const verify = useVerifyEmail();
  const me = useMe();
  const started = useRef(false);

  useEffect(() => {
    if (started.current || !token) return;
    started.current = true;
    verify.mutate(token);
  }, [token, verify]);

  const next = me.data ? (
    <Link to={homeFor(me.data)} className={cardLink}>Go to my dashboard</Link>
  ) : (
    <Link to="/login" className={cardLink}>Sign in</Link>
  );

  return (
    <AuthLayout title="Confirm your email" footer={backToSignIn}>
      {!token ? (
        <ErrorBox>This link is missing its code. Open the link from the email again.</ErrorBox>
      ) : verify.isPending || verify.isIdle ? (
        <div className="grid place-items-center py-4"><Spinner /></div>
      ) : verify.isError ? (
        <div className="space-y-4">
          <ErrorBox>{verify.error.message}</ErrorBox>
          <p className="text-sm font-medium text-muted">
            You can ask for a new link from your account page after signing in.
          </p>
          {next}
        </div>
      ) : (
        <div className="space-y-4">
          <NoticeBox>Your email is confirmed ✓ You can now publish quizzes.</NoticeBox>
          {next}
        </div>
      )}
    </AuthLayout>
  );
}

/** /forgot-password : ask for a reset link. Same answer whether or not the email has an account. */
export function ForgotPasswordPage() {
  const [params] = useSearchParams();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const forgot = useForgotPassword();
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    forgot.mutate(email.trim());
  };
  return (
    <AuthLayout title="Forgot your password?" subtitle="We'll email you a link to choose a new one." footer={backToSignIn}>
      {forgot.isSuccess ? (
        <NoticeBox>If an account exists for {email.trim()}, a reset link is on its way. It works for 1 hour. Check your spam folder too.</NoticeBox>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <GameField label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          {forgot.isError && <ErrorBox>{forgot.error.message}</ErrorBox>}
          <Button type="submit" variant="dark" size="lg" className="w-full text-lg" disabled={forgot.isPending}>
            {forgot.isPending ? "Sending…" : "Send reset link"}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

/** /reset-password?token=… : from the reset email, or the "choose your password" invite. */
export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const welcome = params.get("welcome") === "1";
  const reset = useResetPassword();
  const navigate = useNavigate();
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (pw.length < LIMITS.passwordMin) return setError(`Use at least ${LIMITS.passwordMin} characters.`);
    if (pw !== again) return setError("The passwords don't match.");
    reset.mutate(
      { token, newPassword: pw },
      {
        onSuccess: (d) => (d.user ? navigate(homeFor(d.user), { replace: true }) : navigate("/login", { replace: true })),
        onError: (err) => setError(err.message),
      },
    );
  };

  return (
    <AuthLayout
      title={welcome ? "Welcome! Choose a password" : "Choose a new password"}
      subtitle={welcome ? "Then you can start making quizzes." : "You'll be signed out on your other devices."}
      footer={backToSignIn}
    >
      {!token ? (
        <ErrorBox>This link is missing its code. Open the link from the email again.</ErrorBox>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <GameField label={`New password (at least ${LIMITS.passwordMin} characters)`} type="password" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} />
          <GameField label="New password again" type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} />
          {error && (
            <ErrorBox>
              {error}
              {reset.error && "code" in reset.error && reset.error.code === "TOKEN_INVALID" && (
                <>
                  {" "}
                  <Link to="/forgot-password" className="underline underline-offset-4">Ask for a new link</Link>
                </>
              )}
            </ErrorBox>
          )}
          <Button type="submit" variant="dark" size="lg" className="w-full text-lg" disabled={reset.isPending}>
            {reset.isPending ? "Saving…" : "Save password"}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
