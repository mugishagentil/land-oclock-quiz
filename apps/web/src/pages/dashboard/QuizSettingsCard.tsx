import { useEffect, useState } from "react";
import { LIMITS, REVEAL_CHOICES, TIMER_CHOICES, type QuizDetail, type UpdateQuizBody } from "@loc/shared";
import { useUpdateQuiz } from "../../api/hooks";
import { useToast } from "../../components/toast";
import { Button, cx, gameFieldClass, GameCard, plural } from "../../components/ui";

/** "2026-12-03T09:30" in the viewer's own time zone ⇄ ISO (UTC) for the API. */
const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);
const zoneName = () => {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const short = new Intl.DateTimeFormat(undefined, { timeZoneName: "short" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value;
    return short ? `${tz.replace(/_/g, " ")} (${short})` : tz;
  } catch {
    return "your time zone";
  }
};
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const chip = (on: boolean) =>
  cx(
    "min-h-11 rounded-[var(--radius-game)] px-3.5 text-sm font-bold tabular-nums",
    on ? "press-3d bg-ink text-white" : "border-2 border-line bg-white text-ink hover:bg-lavender-2",
  );

/** Timers and schedule for one quiz. Every change is checked and enforced by the server. */
export function QuizSettingsCard({ quiz }: { quiz: QuizDetail }) {
  const update = useUpdateQuiz(quiz.id);
  const toast = useToast();
  const [allTimer, setAllTimer] = useState(quiz.defaultTimeLimitSec);
  const [opensAt, setOpensAt] = useState(toLocalInput(quiz.opensAt));
  const [closesAt, setClosesAt] = useState(toLocalInput(quiz.closesAt));
  const [limitOn, setLimitOn] = useState(quiz.totalTimeLimitSec !== null);
  const [minutes, setMinutes] = useState(quiz.totalTimeLimitSec ? Math.round(quiz.totalTimeLimitSec / 60) : 10);

  useEffect(() => {
    setOpensAt(toLocalInput(quiz.opensAt));
    setClosesAt(toLocalInput(quiz.closesAt));
    setLimitOn(quiz.totalTimeLimitSec !== null);
    if (quiz.totalTimeLimitSec) setMinutes(Math.round(quiz.totalTimeLimitSec / 60));
  }, [quiz.opensAt, quiz.closesAt, quiz.totalTimeLimitSec]);

  const save = (body: UpdateQuizBody, done: string) =>
    update.mutate(body, { onSuccess: () => toast(done), onError: (e) => toast(e.message, "error") });

  const scheduleChanged = opensAt !== toLocalInput(quiz.opensAt) || closesAt !== toLocalInput(quiz.closesAt);
  const totalChanged = limitOn !== (quiz.totalTimeLimitSec !== null) || (limitOn && minutes * 60 !== quiz.totalTimeLimitSec);
  const minutesOk = Number.isInteger(minutes) && minutes >= LIMITS.totalTimeMinMin && minutes <= LIMITS.totalTimeMaxMin;
  const archived = !!quiz.archivedAt;

  return (
    <GameCard className="mt-6">
      <h2 className="text-xl font-extrabold">Timers and schedule</h2>
      <p className="text-sm font-medium text-muted">Times are in {zoneName()}.</p>

      <div className="mt-5 grid gap-6 lg:grid-cols-2">
        {/* Question timers */}
        <section>
          <h3 className="font-extrabold">Question timer</h3>
          <p className="text-sm font-medium text-muted">
            {quiz.editable ? "Set every question to the same time." : "Locked: people have already played this quiz."}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label htmlFor="all-timer" className="sr-only">Seconds per question</label>
            <select id="all-timer" value={allTimer} disabled={!quiz.editable || archived} onChange={(e) => setAllTimer(Number(e.target.value))} className={cx(gameFieldClass, "mt-0 w-auto")}>
              {TIMER_CHOICES.map((s) => <option key={s} value={s}>{s} seconds</option>)}
            </select>
            <Button variant="dark" disabled={!quiz.editable || archived || update.isPending} onClick={() => save({ applyTimeLimitSec: allTimer }, `Every question now has ${allTimer} seconds`)}>
              Apply to all
            </Button>
          </div>
        </section>

        {/* Result screen */}
        <section>
          <h3 className="font-extrabold">Result screen</h3>
          <p className="text-sm font-medium text-muted">How long students see "Correct / Incorrect" before the next question.</p>
          <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Result screen time">
            {REVEAL_CHOICES.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={quiz.revealSec === s}
                disabled={update.isPending || archived}
                onClick={() => quiz.revealSec !== s && save({ revealSec: s }, s ? `Result screen: ${s} seconds` : "Students tap Next to move on")}
                className={chip(quiz.revealSec === s)}
              >
                {s ? `${s}s` : "Wait for Next"}
              </button>
            ))}
          </div>
        </section>

        {/* Schedule */}
        <section>
          <h3 className="font-extrabold">Open and close automatically</h3>
          <p className="text-sm font-medium text-muted">Optional. Before the opening time the join page counts down; at the closing time the quiz closes by itself.</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <DateField label="Opens at" value={opensAt} onChange={setOpensAt} disabled={archived} />
            <DateField label="Closes at" value={closesAt} onChange={setClosesAt} disabled={archived} />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              variant="dark"
              disabled={!scheduleChanged || update.isPending || archived}
              onClick={() => save({ opensAt: fromLocalInput(opensAt), closesAt: fromLocalInput(closesAt) }, "Schedule saved")}
            >
              Save schedule
            </Button>
            {(quiz.opensAt || quiz.closesAt) && (
              <span className="text-sm font-semibold text-muted">
                {quiz.opensAt && <>Opens {when(quiz.opensAt)}. </>}
                {quiz.closesAt && <>Closes {when(quiz.closesAt)}.</>}
              </span>
            )}
          </div>
        </section>

        {/* Total time */}
        <section>
          <h3 className="font-extrabold">Total time per player</h3>
          <p className="text-sm font-medium text-muted">Optional. From the moment a student joins, they have this long for the whole quiz.</p>
          <label className="mt-2 flex items-center gap-2 font-bold">
            <input type="checkbox" className="size-5 accent-[var(--color-brand)]" checked={limitOn} disabled={archived} onChange={(e) => setLimitOn(e.target.checked)} />
            Limit the total time
          </label>
          {limitOn && (
            <div className="mt-2 flex items-center gap-2">
              <label htmlFor="total-min" className="sr-only">Minutes</label>
              <input
                id="total-min"
                type="number"
                inputMode="numeric"
                min={LIMITS.totalTimeMinMin}
                max={LIMITS.totalTimeMaxMin}
                value={Number.isNaN(minutes) ? "" : minutes}
                onChange={(e) => setMinutes(e.target.valueAsNumber)}
                className={cx(gameFieldClass, "mt-0 w-28")}
              />
              <span className="font-bold">minutes</span>
            </div>
          )}
          {limitOn && !minutesOk && <p className="mt-1 text-sm font-bold text-bad">Choose {LIMITS.totalTimeMinMin}–{LIMITS.totalTimeMaxMin} minutes.</p>}
          <Button
            variant="dark"
            className="mt-3"
            disabled={!totalChanged || (limitOn && !minutesOk) || update.isPending || archived}
            onClick={() => save({ totalTimeLimitSec: limitOn ? minutes * 60 : null }, limitOn ? `Each player has ${plural(minutes, "minute")}` : "No total time limit")}
          >
            Save time limit
          </Button>
        </section>
      </div>
    </GameCard>
  );
}

function DateField({ label, value, onChange, disabled }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const id = `dt-${label.replace(/\s/g, "")}`;
  return (
    <div className="text-sm font-bold">
      <label htmlFor={id}>{label}</label>
      <div className="flex gap-1.5">
        <input id={id} type="datetime-local" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={cx(gameFieldClass, "min-w-0")} />
        {value && (
          <button type="button" disabled={disabled} onClick={() => onChange("")} className="mt-1.5 rounded-[var(--radius-game)] px-2.5 text-muted hover:bg-lavender-2 hover:text-ink" aria-label={`Clear ${label.toLowerCase()}`}>
            ✕
          </button>
        )}
      </div>
    </div>
  );
}
