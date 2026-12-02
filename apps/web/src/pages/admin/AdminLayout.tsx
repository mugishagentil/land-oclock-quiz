import { useState } from "react";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { useLogout, useMe } from "../../api/hooks";
import { ChangePasswordDialog } from "../../components/ChangePassword";
import { GameAdminShell, Spinner } from "../../components/ui";

/** Guards /admin/* (except login) and adds the trainer header. */
export function AdminLayout() {
  const me = useMe();
  const location = useLocation();
  const navigate = useNavigate();
  const logout = useLogout();
  const [changingPassword, setChangingPassword] = useState(false);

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
      onChangePassword={() => setChangingPassword(true)}
    >
      <Outlet />
      {changingPassword && <ChangePasswordDialog onClose={() => setChangingPassword(false)} />}
    </GameAdminShell>
  );
}
