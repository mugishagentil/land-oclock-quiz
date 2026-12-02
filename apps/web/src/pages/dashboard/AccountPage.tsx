import { useState, type FormEvent } from "react";
import { LIMITS } from "@loc/shared";
import { useMe, useResendVerification, useUpdateMe } from "../../api/hooks";
import { ChangePasswordDialog } from "../../components/ChangePassword";
import { useToast } from "../../components/toast";
import { Button, GameCard, GameField, PageTitle } from "../../components/ui";

/** /dashboard/account: name, email status, password and Google sign-in. */
export function AccountPage() {
  const me = useMe();
  const user = me.data!;
  const update = useUpdateMe();
  const resend = useResendVerification();
  const toast = useToast();
  const [name, setName] = useState(user.name);
  const [pw, setPw] = useState(false);

  const onSave = (e: FormEvent) => {
    e.preventDefault();
    update.mutate({ name: name.trim() }, { onSuccess: () => toast("Name saved"), onError: (err) => toast(err.message, "error") });
  };

  return (
    <>
      <PageTitle title="My account" back={{ to: "/dashboard", label: "My quizzes" }} />
      <div className="grid gap-4 lg:grid-cols-2">
        <GameCard>
          <h2 className="text-xl font-extrabold">Profile</h2>
          <form onSubmit={onSave} className="mt-4 space-y-4">
            <GameField label="Name" required maxLength={LIMITS.nameMax} value={name} onChange={(e) => setName(e.target.value)} />
            <Button type="submit" variant="dark" disabled={update.isPending || !name.trim() || name.trim() === user.name}>
              {update.isPending ? "Saving…" : "Save name"}
            </Button>
          </form>
          <dl className="mt-6 space-y-1 text-sm">
            <div className="flex gap-2"><dt className="font-bold">Role:</dt><dd className="font-semibold text-muted">{user.role === "ADMIN" ? "Admin" : "Creator"}</dd></div>
          </dl>
        </GameCard>

        <GameCard>
          <h2 className="text-xl font-extrabold">Email</h2>
          <p className="mt-2 font-bold break-all">{user.email}</p>
          {user.emailVerified ? (
            <p className="mt-2 inline-flex rounded-[var(--radius-game)] bg-ok px-2.5 py-1 text-xs font-bold tracking-wide text-white uppercase">Confirmed ✓</p>
          ) : (
            <div className="mt-2 space-y-3">
              <p className="text-sm font-medium text-muted">Not confirmed yet. Open the link we emailed you to publish quizzes.</p>
              <Button
                variant="light"
                className="border-2 border-line"
                disabled={resend.isPending || resend.isSuccess}
                onClick={() => resend.mutate(undefined, { onSuccess: () => toast("New link sent"), onError: (e) => toast(e.message, "error") })}
              >
                {resend.isSuccess ? "Link sent ✓" : "Send the link again"}
              </Button>
            </div>
          )}
        </GameCard>

        <GameCard>
          <h2 className="text-xl font-extrabold">Sign-in methods</h2>
          <ul className="mt-3 space-y-3">
            <li className="flex flex-wrap items-center justify-between gap-3">
              <span>
                <strong>Password</strong>
                <span className="block text-sm font-medium text-muted">{user.hasPassword ? "You can sign in with your email and password." : "Not set. You sign in with Google."}</span>
              </span>
              <Button variant="light" className="border-2 border-line" onClick={() => setPw(true)}>
                {user.hasPassword ? "Change password" : "Add a password"}
              </Button>
            </li>
            <li className="flex flex-wrap items-center justify-between gap-3">
              <span>
                <strong>Google</strong>
                <span className="block text-sm font-medium text-muted">
                  {user.googleLinked ? "Linked. You can use “Continue with Google”." : "Not linked. Use “Continue with Google” on the sign-in page with this email to link it."}
                </span>
              </span>
              {user.googleLinked && <span className="rounded-[var(--radius-game)] bg-ok px-2.5 py-1 text-xs font-bold tracking-wide text-white uppercase">Linked ✓</span>}
            </li>
          </ul>
        </GameCard>
      </div>
      {pw && <ChangePasswordDialog hasPassword={user.hasPassword} onClose={() => setPw(false)} />}
    </>
  );
}
