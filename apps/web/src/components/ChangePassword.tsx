import { useEffect, useRef, useState, type FormEvent } from "react";
import { changePasswordBodySchema, LIMITS } from "@loc/shared";
import { useChangePassword } from "../api/hooks";
import { useToast } from "./toast";
import { Button, GameField } from "./ui";

/**
 * Game-style dialog: current password, new password twice. Accounts without a password
 * (Google-only) set one without the "current password" box.
 */
export function ChangePasswordDialog({ onClose, hasPassword = true }: { onClose: () => void; hasPassword?: boolean }) {
  const change = useChangePassword();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    box.current?.querySelector("input")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (next !== again) return setError("The new passwords don't match.");
    const parsed = changePasswordBodySchema.safeParse({ currentPassword: hasPassword ? current : undefined, newPassword: next });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check the fields.");
    change.mutate(parsed.data, {
      onSuccess: () => {
        toast(hasPassword ? "Password changed" : "Password saved. You can now also sign in with your email.");
        onClose();
      },
      onError: (err) => setError(err.message),
    });
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#1e1e2c]/70 px-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="cp-title" className="game-card w-full max-w-sm p-6 text-ink">
        <h2 id="cp-title" className="text-xl font-extrabold">{hasPassword ? "Change password" : "Add a password"}</h2>
        {!hasPassword && <p className="mt-1 text-sm font-medium text-muted">You sign in with Google. Add a password to also sign in with your email.</p>}
        <form onSubmit={onSubmit} className="mt-4 space-y-4">
          {hasPassword && (
            <GameField label="Current password" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
          )}
          <GameField label={`New password (at least ${LIMITS.passwordMin} characters)`} type="password" autoComplete="new-password" required value={next} onChange={(e) => setNext(e.target.value)} />
          <GameField label="New password again" type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} />
          {error && (
            <p role="alert" className="rounded-[var(--radius-game)] bg-bad px-3 py-2.5 text-sm font-bold text-white">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="light" className="border-2 border-line" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="dark" disabled={change.isPending}>
              {change.isPending ? "Saving…" : "Save password"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
