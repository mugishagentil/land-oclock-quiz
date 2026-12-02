import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { LIMITS } from "@loc/shared";
import { useAdminCreateUser, useAdminUsers } from "../../api/hooks";
import { useToast } from "../../components/toast";
import { Button, GameCard, GameField, PageTitle, Spinner } from "../../components/ui";
import { ErrorBox } from "../../components/auth";
import { Pager, searchClass, selectClass, timeAgo, useDebounced, UserStatusChip } from "./shared";

/** /admin/users: everyone with an account. */
export function UsersPage() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const role = params.get("role") ?? "";
  const status = params.get("status") ?? "";
  const page = Number(params.get("page")) || 1;
  const dq = useDebounced(q);
  const users = useAdminUsers({ q: dq, role, status, page });
  const [adding, setAdding] = useState(false);

  const setParam = (k: string, v: string) =>
    setParams((p) => {
      const n = new URLSearchParams(p);
      if (v) n.set(k, v);
      else n.delete(k);
      if (k !== "page") n.delete("page");
      return n;
    });
  useEffect(() => {
    if ((params.get("q") ?? "") !== dq) setParam("q", dq);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq]);

  return (
    <>
      <PageTitle
        title="Users"
        subtitle={users.data ? `${users.data.total} ${users.data.total === 1 ? "account" : "accounts"}` : " "}
        action={<Button onClick={() => setAdding(true)}>Add user</Button>}
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <label className="sr-only" htmlFor="user-search">Search users</label>
        <input id="user-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or email" className={searchClass} />
        <select aria-label="Role" value={role} onChange={(e) => setParam("role", e.target.value)} className={selectClass}>
          <option value="">All roles</option>
          <option value="TRAINER">Creators</option>
          <option value="ADMIN">Admins</option>
        </select>
        <select aria-label="Status" value={status} onChange={(e) => setParam("status", e.target.value)} className={selectClass}>
          <option value="">Any status</option>
          <option value="ACTIVE">Active</option>
          <option value="PENDING">Waiting for approval</option>
          <option value="SUSPENDED">Suspended</option>
        </select>
      </div>

      {users.isPending ? (
        <div className="grid place-items-center py-10"><Spinner /></div>
      ) : users.isError ? (
        <GameCard className="font-bold text-bad">{users.error.message}</GameCard>
      ) : users.data.items.length === 0 ? (
        <GameCard className="text-center font-bold text-muted">No users match.</GameCard>
      ) : (
        <ul className="flex flex-col gap-2">
          {users.data.items.map((u) => (
            <li key={u.id}>
              <Link
                to={`/admin/users/${u.id}`}
                className="press-3d grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-1 rounded-[var(--radius-game)] bg-white px-4 py-3 text-ink hover:bg-lavender-2 md:grid-cols-[auto_1.4fr_auto_auto_auto_auto]"
              >
                <Avatar name={u.name} url={u.avatarUrl} />
                <span className="min-w-0">
                  <span className="block truncate font-bold">{u.name}</span>
                  <span className="block truncate text-sm font-semibold text-muted">{u.email}</span>
                </span>
                <UserStatusChip user={u} />
                <span className="hidden text-sm font-semibold text-muted md:inline">{u.googleLinked ? "Google" : "Email"}{!u.emailVerified && " · unconfirmed"}</span>
                <span className="hidden text-sm font-semibold text-muted tabular-nums md:inline">{u.quizCount} {u.quizCount === 1 ? "quiz" : "quizzes"}</span>
                <span className="hidden text-sm font-semibold text-muted md:inline">{u.lastLoginAt ? `Seen ${timeAgo(u.lastLoginAt)}` : `Joined ${timeAgo(u.createdAt)}`}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {users.data && <Pager page={page} total={users.data.total} pageSize={users.data.pageSize} onPage={(p) => setParam("page", String(p))} />}
      {adding && <AddUserDialog onClose={() => setAdding(false)} />}
    </>
  );
}

export function Avatar({ name, url, size = "size-10" }: { name: string; url: string | null; size?: string }) {
  const initials = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return url ? (
    <img src={url} alt="" referrerPolicy="no-referrer" className={`${size} flex-none rounded-full object-cover`} />
  ) : (
    <span className={`${size} grid flex-none place-items-center rounded-full bg-brand text-sm font-extrabold text-white`} aria-hidden="true">{initials}</span>
  );
}

function AddUserDialog({ onClose }: { onClose: () => void }) {
  const create = useAdminCreateUser();
  const toast = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"TRAINER" | "ADMIN">("TRAINER");
  const [password, setPassword] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector("input")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate(
      { name: name.trim(), email: email.trim(), role, ...(password && { password }) },
      {
        onSuccess: () => {
          toast(password ? "User added" : "User added. They'll get an email to choose a password.");
          onClose();
        },
      },
    );
  };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#1e1e2c]/70 px-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="add-user-title" className="game-card w-full max-w-sm p-6 text-ink">
        <h2 id="add-user-title" className="text-xl font-extrabold">Add a user</h2>
        <form onSubmit={onSubmit} className="mt-4 space-y-4">
          <GameField label="Name" required maxLength={LIMITS.nameMax} value={name} onChange={(e) => setName(e.target.value)} />
          <GameField label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <div className="text-sm font-bold">
            <label htmlFor="new-role">Role</label>
            <select id="new-role" value={role} onChange={(e) => setRole(e.target.value as "TRAINER" | "ADMIN")} className={`${selectClass} mt-1.5 block w-full`}>
              <option value="TRAINER">Creator</option>
              <option value="ADMIN">Admin</option>
            </select>
          </div>
          <GameField label="Password (optional)" type="password" autoComplete="new-password" minLength={LIMITS.passwordMin} value={password} onChange={(e) => setPassword(e.target.value)} />
          <p className="-mt-2 text-xs font-medium text-muted">Leave it empty to email them a link to choose their own (recommended).</p>
          {create.isError && <ErrorBox>{create.error.message}</ErrorBox>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="light" className="border-2 border-line" onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="dark" disabled={create.isPending}>{create.isPending ? "Adding…" : "Add user"}</Button>
          </div>
        </form>
      </div>
    </div>
  );
}
