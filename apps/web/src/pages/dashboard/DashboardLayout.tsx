import { useState, type ReactNode } from "react";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router";
import type { User } from "@loc/shared";
import { useLogout, useMe, useResendVerification } from "../../api/hooks";
import { ChangePasswordDialog } from "../../components/ChangePassword";
import { useToast } from "../../components/toast";
import { GameAdminShell, Spinner, type NavItem } from "../../components/ui";

const CREATOR_NAV: NavItem[] = [
  { to: "/dashboard", label: "My quizzes", end: true },
  { to: "/dashboard/quizzes/new", label: "Create quiz" },
];
const ADMIN_NAV: NavItem[] = [
  { to: "/admin", label: "Overview", end: true },
  { to: "/admin/users", label: "Users" },
  { to: "/admin/quizzes", label: "All quizzes" },
  { to: "/admin/activity", label: "Activity" },
  { to: "/admin/settings", label: "Settings" },
  { to: "/dashboard", label: "My quizzes ↗", end: true },
];

/** Waits for /me; sends signed-out visitors to /login and remembers where they were going. */
export function RequireUser({ children }: { children: (user: User) => ReactNode }) {
  const me = useMe();
  const location = useLocation();
  if (me.isPending) {
    return (
      <div className="bg-game grid min-h-dvh place-items-center">
        <Spinner />
      </div>
    );
  }
  if (!me.data) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  return <>{children(me.data)}</>;
}

/** The shell shared by the creator dashboard and the admin console. */
function Shell({ user, area, children }: { user: User; area: "dashboard" | "admin"; children: ReactNode }) {
  const navigate = useNavigate();
  const logout = useLogout();
  const [changingPassword, setChangingPassword] = useState(false);
  const nav =
    area === "admin"
      ? ADMIN_NAV
      : user.role === "ADMIN"
        ? [...CREATOR_NAV, { to: "/admin", label: "Admin" }]
        : CREATOR_NAV;
  return (
    <GameAdminShell
      user={user}
      nav={nav}
      home={area === "admin" ? "/admin" : "/dashboard"}
      label={area === "admin" ? "Admin" : "Dashboard"}
      banner={area === "dashboard" && !user.emailVerified ? <VerifyBanner email={user.email} /> : undefined}
      onLogout={() => logout.mutate(undefined, { onSuccess: () => navigate("/login") })}
      onChangePassword={() => setChangingPassword(true)}
    >
      {children}
      {changingPassword && <ChangePasswordDialog hasPassword={user.hasPassword} onClose={() => setChangingPassword(false)} />}
    </GameAdminShell>
  );
}

/** Guards /dashboard/* (any signed-in, active account). */
export function DashboardLayout() {
  return (
    <RequireUser>
      {(user) => (
        <Shell user={user} area="dashboard">
          <Outlet />
        </Shell>
      )}
    </RequireUser>
  );
}

/** Guards /admin/* (admins only). */
export function AdminLayout() {
  return (
    <RequireUser>
      {(user) =>
        user.role !== "ADMIN" ? (
          <Navigate to="/dashboard" replace />
        ) : (
          <Shell user={user} area="admin">
            <Outlet />
          </Shell>
        )
      }
    </RequireUser>
  );
}

function VerifyBanner({ email }: { email: string }) {
  const resend = useResendVerification();
  const toast = useToast();
  return (
    <div className="bg-warn-600 text-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 text-sm font-bold sm:px-6">
        <span>Check your inbox ({email}) to confirm your email. You need it to publish quizzes.</span>
        <button
          type="button"
          disabled={resend.isPending || resend.isSuccess}
          onClick={() =>
            resend.mutate(undefined, {
              onSuccess: () => toast("New link sent. Check your inbox and spam folder."),
              onError: (e) => toast(e.message, "error"),
            })
          }
          className="underline underline-offset-4 hover:no-underline disabled:no-underline disabled:opacity-75"
        >
          {resend.isSuccess ? "Link sent ✓" : resend.isPending ? "Sending…" : "Send the link again"}
        </button>
      </div>
    </div>
  );
}
