import { useEffect, useState } from "react";
import { TIMER_CHOICES, type SiteSettings } from "@loc/shared";
import { useAuthConfig, useSaveSiteSettings, useSiteSettings } from "../../api/hooks";
import { useToast } from "../../components/toast";
import { Button, cx, GameCard, gameFieldClass, PageTitle, Spinner } from "../../components/ui";

/** /admin/settings: site-wide switches. */
export function SettingsPage() {
  const settings = useSiteSettings();
  const config = useAuthConfig();
  const save = useSaveSiteSettings();
  const toast = useToast();
  const [max, setMax] = useState(50);
  useEffect(() => {
    if (settings.data) setMax(settings.data.maxQuizzesPerCreator);
  }, [settings.data]);

  if (settings.isPending) return <div className="grid place-items-center py-16"><Spinner /></div>;
  if (settings.isError) return <GameCard className="font-bold text-bad">{settings.error.message}</GameCard>;
  const s = settings.data;
  const set = (body: Partial<SiteSettings>, done: string) =>
    save.mutate(body, { onSuccess: () => toast(done), onError: (e) => toast(e.message, "error") });
  const maxOk = Number.isInteger(max) && max >= 1 && max <= 1000;

  return (
    <>
      <PageTitle title="Settings" subtitle="Changes take effect straight away." />
      <div className="grid gap-4 lg:grid-cols-2">
        <GameCard>
          <h2 className="text-xl font-extrabold">Sign-ups</h2>
          <ul className="mt-3 space-y-4">
            <Switch
              label="Anyone can sign up"
              hint="Off: the sign-up page is closed. You can still add people from Users."
              on={s.signupsEnabled}
              disabled={save.isPending}
              onChange={(v) => set({ signupsEnabled: v }, v ? "Sign-ups are open" : "Sign-ups are closed")}
            />
            <Switch
              label="New creators need approval"
              hint="On: new accounts wait until an admin approves them in Users."
              on={s.requireApproval}
              disabled={save.isPending}
              onChange={(v) => set({ requireApproval: v }, v ? "New accounts now need approval" : "New accounts are active straight away")}
            />
            <Switch
              label="Continue with Google"
              hint={config.data?.googleClientId ? "Shows the Google button on sign-in and sign-up." : "GOOGLE_CLIENT_ID is not set on the server, so the button stays hidden."}
              on={s.googleEnabled}
              disabled={save.isPending}
              onChange={(v) => set({ googleEnabled: v }, v ? "Google sign-in on" : "Google sign-in off")}
            />
          </ul>
        </GameCard>

        <GameCard>
          <h2 className="text-xl font-extrabold">Quizzes</h2>
          <div className="mt-3 space-y-5">
            <div>
              <label htmlFor="max-quizzes" className="font-bold">Quizzes per creator</label>
              <p className="text-sm font-medium text-muted">Archived quizzes don't count. Admins have no limit.</p>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  id="max-quizzes"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={1000}
                  value={Number.isNaN(max) ? "" : max}
                  onChange={(e) => setMax(e.target.valueAsNumber)}
                  className={cx(gameFieldClass, "mt-0 w-28")}
                />
                <Button variant="dark" disabled={!maxOk || max === s.maxQuizzesPerCreator || save.isPending} onClick={() => set({ maxQuizzesPerCreator: max }, `Limit set to ${max}`)}>
                  Save
                </Button>
              </div>
            </div>
            <div>
              <label htmlFor="default-timer" className="font-bold">Default question timer</label>
              <p className="text-sm font-medium text-muted">Used for new questions in new quizzes.</p>
              <select
                id="default-timer"
                value={s.defaultTimeLimitSec}
                disabled={save.isPending}
                onChange={(e) => set({ defaultTimeLimitSec: Number(e.target.value) }, `Default timer: ${e.target.value} seconds`)}
                className={cx(gameFieldClass, "w-auto")}
              >
                {TIMER_CHOICES.map((t) => <option key={t} value={t}>{t} seconds</option>)}
              </select>
            </div>
          </div>
        </GameCard>
      </div>
    </>
  );
}

function Switch({ label, hint, on, disabled, onChange }: { label: string; hint: string; on: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <li className="flex items-start justify-between gap-4">
      <span>
        <span className="block font-bold">{label}</span>
        <span className="block text-sm font-medium text-muted">{hint}</span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!on)}
        className={cx("relative mt-1 h-7 w-12 flex-none rounded-full transition-colors", on ? "bg-ok" : "bg-line")}
      >
        <span className={cx("absolute top-1 size-5 rounded-full bg-white shadow transition-[left]", on ? "left-6" : "left-1")} />
      </button>
    </li>
  );
}
