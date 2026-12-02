import { Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { useLogout, useMe } from "../../api/hooks";
import { GameAdminShell, Spinner } from "../../components/ui";

/** Guards /admin/* (except login) and adds the trainer header. */
export function AdminLayout() {
  const me = useMe();
  const location = useLocation();
  const navigate = useNavigate();
  const logout = useLogout();

  if (me.isPending) {
    return (
      <div className="bg-game grid min-h-dvh place-items-center">
        <Spinner />
      </div>
    );
  }
  if (!me.data) {
    return <Navigate to={`/admin/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  }

  return (
    <GameAdminShell
      user={me.data}
      onLogout={() => logout.mutate(undefined, { onSuccess: () => navigate("/admin/login") })}
    >
      <Outlet />
    </GameAdminShell>
  );
}
