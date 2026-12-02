import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { ShapeRow } from "./game";
import { GameCard, Logo } from "./ui";

/** Shared frame for sign-in, sign-up and the email-link pages. */
export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="bg-game flex min-h-dvh flex-col items-center justify-center px-4 py-10 text-white">
      <Link to="/" aria-label="Land O'clock Quiz home">
        <Logo tone="dark" className="h-9 sm:h-11" />
      </Link>
      <p className="mt-3 text-xs font-bold tracking-[0.25em] text-white/80 uppercase">Quiz creators</p>
      <GameCard className="mt-8 w-full max-w-sm">
        <ShapeRow className="mb-4" />
        <h1 className="text-center text-2xl font-extrabold">{title}</h1>
        {subtitle && <p className="mt-1 text-center text-sm font-medium text-muted">{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </GameCard>
      {footer && <div className="mt-8 text-center text-sm text-white/85">{footer}</div>}
    </div>
  );
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="rounded-[var(--radius-game)] bg-bad px-3 py-2.5 text-sm font-bold text-white">
      {children}
    </div>
  );
}

export function NoticeBox({ children, tone = "ok" }: { children: ReactNode; tone?: "ok" | "info" }) {
  return (
    <div role="status" className={`rounded-[var(--radius-game)] px-3 py-2.5 text-sm font-bold text-white ${tone === "ok" ? "bg-ok" : "bg-purple"}`}>
      {children}
    </div>
  );
}

export function OrDivider() {
  return (
    <div className="my-5 flex items-center gap-3 text-xs font-bold tracking-widest text-muted uppercase" aria-hidden="true">
      <span className="h-0.5 flex-1 bg-line" />
      or
      <span className="h-0.5 flex-1 bg-line" />
    </div>
  );
}

export const footerLink = "font-bold text-white underline underline-offset-4 hover:text-white/80";
export const cardLink = "font-bold text-purple underline underline-offset-4 hover:text-ink";

/* ---------- Sign in with Google (Google Identity Services, pop-up mode) ---------- */

type GoogleId = {
  accounts: {
    id: {
      initialize: (o: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: "popup"; auto_select?: boolean; itp_support?: boolean }) => void;
      renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
      cancel: () => void;
    };
  };
};
declare global {
  interface Window {
    google?: GoogleId;
  }
}

let gsiScript: Promise<GoogleId> | undefined;
/** Loads Google's sign-in script once, only on the pages that show the button. */
function loadGsi(): Promise<GoogleId> {
  if (window.google?.accounts?.id) return Promise.resolve(window.google);
  return (gsiScript ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => (window.google ? resolve(window.google) : reject(new Error("Google sign-in didn't load")));
    s.onerror = () => {
      gsiScript = undefined;
      reject(new Error("Google sign-in didn't load"));
    };
    document.head.appendChild(s);
  }));
}

/**
 * Google's official "Continue with Google" button. Google gives us a signed ID token,
 * which the API checks before signing the person in.
 */
export function GoogleButton({ clientId, onCredential, text = "continue_with" }: { clientId: string; onCredential: (credential: string) => void; text?: "continue_with" | "signup_with" | "signin_with" }) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onCredential);
  cb.current = onCredential;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadGsi()
      .then((g) => {
        if (cancelled || !ref.current) return;
        g.accounts.id.initialize({ client_id: clientId, callback: (r) => cb.current(r.credential), ux_mode: "popup", auto_select: false, itp_support: true });
        const width = Math.min(400, Math.max(200, Math.floor(ref.current.getBoundingClientRect().width)));
        g.accounts.id.renderButton(ref.current, { type: "standard", theme: "outline", size: "large", shape: "rectangular", text, logo_alignment: "center", width });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [clientId, text]);

  if (failed) {
    return <p className="text-center text-sm font-semibold text-muted">Google sign-in couldn't load. Check your connection, or use your email below.</p>;
  }
  return <div ref={ref} className="flex min-h-11 w-full justify-center" />;
}
