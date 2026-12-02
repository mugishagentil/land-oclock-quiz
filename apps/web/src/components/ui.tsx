import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import { Link, NavLink } from "react-router";

const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(" ");

/** Land O'clock wordmark. `tone="light"` for light backgrounds, `"dark"` for purple/dark ones. */
export function Logo({
  tone = "light",
  className,
}: {
  tone?: "light" | "dark";
  className?: string;
}) {
  return (
    <img
      src={tone === "light" ? "/logo-on-light.png" : "/logo-on-dark.png"}
      alt="Land O'clock"
      width={1090}
      height={150}
      className={cx("h-6 w-auto select-none", tone === "light" && "mix-blend-multiply", className)}
      draggable={false}
    />
  );
}

/** The coral O' mark. Spins as a loader. */
export function Spinner({ label = "Loading", className }: { label?: string; className?: string }) {
  return (
    <img
      src="/icon-512.png"
      alt={label}
      role="status"
      className={cx("size-10 animate-spin [animation-duration:1.2s]", className)}
    />
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "danger" | "purple" | "dark" | "ghost" | "light";
  size?: "md" | "lg";
};

/** Chunky game button: small corners and a darker bottom edge that sinks when pressed. */
export function Button({ variant = "primary", size = "md", className, ...props }: ButtonProps) {
  return (
    <button
      {...props}
      className={cx(
        "press-3d inline-flex items-center justify-center gap-2 rounded-[var(--radius-game)] font-bold disabled:cursor-not-allowed disabled:opacity-45",
        size === "md" ? "min-h-11 px-5 text-sm" : "min-h-14 px-7 text-base",
        variant === "primary" && "bg-brand text-white hover:bg-brand-600",
        variant === "danger" && "bg-bad text-white hover:brightness-95",
        variant === "purple" && "bg-purple text-white hover:bg-purple-3",
        variant === "dark" && "bg-ink text-white hover:bg-ink-2",
        variant === "ghost" && "bg-white/15 text-white hover:bg-white/25",
        variant === "light" && "bg-surface text-ink hover:bg-lavender-2",
        className,
      )}
    />
  );
}

/** White game card: small corners, hard drop shadow. */
export function GameCard({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={cx("game-card p-5 sm:p-6", className)} />;
}

/** Text field in the game style (same as the student nickname box, left-aligned). */
export const gameFieldClass =
  "mt-1.5 block w-full rounded-[var(--radius-game)] border-2 border-line bg-white px-3.5 py-3 font-semibold text-ink placeholder:font-medium placeholder:text-muted focus:border-ink focus:outline-none";

export function GameField({
  label,
  className,
  type,
  id,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const isPassword = type === "password";
  const [show, setShow] = useState(false);
  return (
    <div className={cx("block text-sm font-bold", className)}>
      <label htmlFor={inputId}>{label}</label>
      <div className="relative">
        <input
          {...props}
          id={inputId}
          type={isPassword && show ? "text" : type}
          className={cx(gameFieldClass, isPassword && "pr-12")}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            aria-label={show ? "Hide password" : "Show password"}
            aria-pressed={show}
            aria-controls={inputId}
            className="absolute top-[calc(50%+3px)] right-1 grid size-11 -translate-y-1/2 place-items-center rounded-[var(--radius-game)] text-muted hover:bg-lavender-2 hover:text-ink"
          >
            <EyeIcon off={show} />
          </button>
        )}
      </div>
    </div>
  );
}

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M3 3l18 18" />}
    </svg>
  );
}

/** Big white title on the purple background, optional subtitle and one main action. */
export function PageTitle({
  title,
  subtitle,
  action,
  back,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  back?: { to: string; label: string };
}) {
  return (
    <div className="mb-6 text-white">
      {back && (
        <Link to={back.to} className="text-sm font-bold text-white/80 hover:text-white">
          ← {back.label}
        </Link>
      )}
      <div className="mt-1 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl font-extrabold drop-shadow-[0_2px_0_rgba(0,0,0,0.15)] sm:text-4xl">
            {title}
          </h1>
          {subtitle && <div className="mt-1 font-medium text-white/85">{subtitle}</div>}
        </div>
        {action}
      </div>
    </div>
  );
}

/** Open / Scheduled / Closed / Draft chip: square-ish, white bold text. */
export function StatusChip({
  status,
  opensAt,
}: {
  status: "OPEN" | "CLOSED" | "DRAFT";
  /** An OPEN quiz whose opening time is still ahead shows as "Scheduled". */
  opensAt?: string | null;
}) {
  const scheduled = status === "OPEN" && !!opensAt && new Date(opensAt).getTime() > Date.now();
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-[var(--radius-game)] px-2.5 py-1 text-xs font-bold tracking-wide whitespace-nowrap text-white uppercase",
        scheduled ? "bg-purple" : status === "OPEN" ? "bg-ok" : status === "CLOSED" ? "bg-bad" : "bg-muted",
      )}
    >
      {scheduled ? "Scheduled" : status === "OPEN" ? "Open" : status === "CLOSED" ? "Closed" : "Draft"}
    </span>
  );
}

/* ---------- creator / admin shell: game background, dark top bar with chunky tabs ---------- */

export type NavItem = { to: string; label: string; end?: boolean };

const tabClass = ({ isActive }: { isActive: boolean }) =>
  cx(
    "inline-flex min-h-10 items-center rounded-[var(--radius-game)] px-4 text-sm font-bold whitespace-nowrap",
    isActive ? "press-3d bg-white text-ink" : "text-white/80 hover:bg-white/10 hover:text-white",
  );

export function GameAdminShell({
  children,
  user,
  nav,
  home = "/dashboard",
  label = "Dashboard",
  banner,
  onLogout,
  onChangePassword,
}: {
  children: ReactNode;
  user?: AccountUser;
  nav: NavItem[];
  home?: string;
  label?: string;
  /** Full-width notice under the top bar (e.g. "confirm your email"). */
  banner?: ReactNode;
  onLogout?: () => void;
  onChangePassword?: () => void;
}) {
  const initials = user?.name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <div className="bg-game flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 bg-ink text-white shadow-[0_3px_0_rgba(0,0,0,0.2)]">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3 sm:px-6">
          <Link to={home} className="flex-none">
            <Logo tone="dark" className="h-5 sm:h-6" />
          </Link>
          <nav className="hidden items-center gap-1.5 md:flex" aria-label={label}>
            {nav.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className={tabClass}>
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto">
            {user && (
              <AccountMenu
                user={user}
                initials={initials ?? ""}
                onLogout={onLogout}
                onChangePassword={onChangePassword}
              />
            )}
          </div>
        </div>
        <nav className="flex gap-1.5 overflow-x-auto px-4 pb-3 md:hidden" aria-label={label}>
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={tabClass}>
              {n.label}
            </NavLink>
          ))}
        </nav>
      </header>
      {banner}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}

type AccountUser = { name: string; role: string; email?: string; avatarUrl?: string | null };

/** Avatar button that opens a small account card (name, role, email, Sign out). */
function AccountMenu({
  user,
  initials,
  onLogout,
  onChangePassword,
}: {
  user: AccountUser;
  initials: string;
  onLogout?: () => void;
  onChangePassword?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const role = user.role === "ADMIN" ? "Admin" : "Creator";
  return (
    <div ref={wrap} className="relative">
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`Account: ${user.name}`}
        className={cx(
          "grid size-10 place-items-center rounded-full bg-brand text-sm font-extrabold text-white shadow-[0_3px_0_rgb(0_0_0/0.25)] transition-transform hover:brightness-110 active:translate-y-px",
          open && "ring-[3px] ring-white",
        )}
      >
        {user.avatarUrl ? (
          <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" className="size-full rounded-full object-cover" />
        ) : (
          initials
        )}
      </button>
      {open && (
        <div
          id={menuId}
          className="game-card absolute top-[calc(100%+10px)] right-0 z-40 w-64 overflow-hidden text-ink"
        >
          <div className="flex items-center gap-3 px-4 py-4">
            <span
              className="grid size-11 flex-none place-items-center rounded-full bg-brand text-sm font-extrabold text-white"
              aria-hidden="true"
            >
              {initials}
            </span>
            <div className="min-w-0 leading-tight">
              <p className="truncate font-extrabold">{user.name}</p>
              <p className="mt-0.5 text-sm font-semibold text-muted">{role}</p>
              {user.email && (
                <p className="mt-0.5 truncate text-xs font-medium text-muted">{user.email}</p>
              )}
            </div>
          </div>
          {(onLogout || onChangePassword) && (
            <div className="border-t-2 border-line p-2">
              <Link
                to="/dashboard/account"
                onClick={() => setOpen(false)}
                className="flex w-full items-center gap-2 rounded-[var(--radius-game)] px-3 py-2.5 text-left text-sm font-bold text-ink hover:bg-lavender-2"
              >
                <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 21a8 8 0 0 1 16 0" strokeLinecap="round" />
                </svg>
                My account
              </Link>
              {onChangePassword && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onChangePassword();
                  }}
                  className="flex w-full items-center gap-2 rounded-[var(--radius-game)] px-3 py-2.5 text-left text-sm font-bold text-ink hover:bg-lavender-2"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="size-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <rect x="4" y="11" width="16" height="10" rx="2" />
                    <path d="M8 11V8a4 4 0 0 1 8 0v3" strokeLinecap="round" />
                  </svg>
                  Change password
                </button>
              )}
              {onLogout && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onLogout();
                  }}
                  className="flex w-full items-center gap-2 rounded-[var(--radius-game)] px-3 py-2.5 text-left text-sm font-bold text-bad hover:bg-bad/8"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="size-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path
                      d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  Sign out
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Game shell for student play and the projector screen: deep purple with faint shapes. */
export function PlayShell({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="bg-game flex min-h-dvh flex-col text-white">
      <header className="flex items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <Link to="/" className="inline-flex">
          <Logo tone="dark" className="h-5" />
        </Link>
        {right}
      </header>
      <main className="flex flex-1 flex-col">{children}</main>
    </div>
  );
}

/** "1 question", "3 questions". */
export const plural = (n: number, word: string) => `${n.toLocaleString()} ${n === 1 ? word : `${word}s`}`;

export { cx };
