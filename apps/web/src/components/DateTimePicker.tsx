import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { cx } from "./ui";

/**
 * Date + time picker in the game style, used instead of the browser's own
 * `datetime-local` popup. The value is the same local string that input uses
 * ("2026-12-03T09:30", empty when nothing is picked), in the viewer's time zone.
 *
 * Desktop: a card that opens under the field. Phones: a sheet from the bottom of the screen.
 * Keyboard: arrows move between days, PageUp/PageDown change month, Enter picks,
 * Escape closes; the hour and minute boxes take ↑/↓.
 */

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const QUICK_TIMES: [number, number][] = [
  [8, 0],
  [9, 0],
  [12, 0],
  [14, 0],
  [17, 0],
];
const MINUTE_STEP = 5;
/** Height of the open card on desktop (px), to decide whether it opens above or below. */
const PANEL_HEIGHT = 520;

const pad = (n: number) => String(n).padStart(2, "0");
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const addMonths = (d: Date, n: number) => {
  // Keep the day when possible (31 Jan + 1 month → 28/29 Feb, not 3 Mar).
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
  return new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last));
};
const sameDay = (a: Date, b: Date) => dayKey(a) === dayKey(b);

/** "2026-12-03T09:30" → Date (local). Empty or invalid → null. */
function parse(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!m) return null;
  const d = new Date(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!);
  return Number.isNaN(d.getTime()) ? null : d;
}
const format = (d: Date) => `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** The 42 days shown for a month, Monday first. */
function monthGrid(month: Date) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7; // Monday = 0
  return Array.from({ length: 42 }, (_, i) => addDays(first, i - offset));
}

/** A sensible time for a newly picked day: the next whole hour today, otherwise 09:00. */
function defaultTimeFor(day: Date, now: Date): [number, number] {
  if (sameDay(day, now)) return [Math.min(23, now.getHours() + 1), 0];
  return [9, 0];
}

export function DateTimePicker({
  label,
  value,
  onChange,
  disabled,
  min,
  placeholder = "Pick a date and time",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Days before this one can't be picked, and a time before it is flagged. */
  min?: Date;
  placeholder?: string;
}) {
  const id = useId();
  const selected = parse(value);
  const [open, setOpen] = useState(false);
  /** Desktop: open above the field when there isn't room for the card below it. */
  const [dropUp, setDropUp] = useState(false);
  const [view, setView] = useState(() => startOfDay(selected ?? new Date()));
  const [focusDay, setFocusDay] = useState(() => startOfDay(selected ?? new Date()));
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);

  const minDay = min ? startOfDay(min) : null;
  const isBlocked = (d: Date) => !!minDay && d < minDay;

  const openPanel = () => {
    const start = startOfDay(selected ?? (minDay && minDay > new Date() ? minDay : new Date()));
    setView(start);
    setFocusDay(start);
    moveFocus.current = true;
    const r = triggerRef.current?.getBoundingClientRect();
    if (r) {
      const below = window.innerHeight - r.bottom;
      // Above only when the whole card fits there (under the 72px top bar); otherwise below,
      // and the page scrolls just enough to show it.
      setDropUp(below < PANEL_HEIGHT && r.top - 72 >= PANEL_HEIGHT);
    }
    setOpen(true);
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };

  // Close on a click outside; Escape closes and returns to the field.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!panelRef.current?.contains(t) && !triggerRef.current?.contains(t)) close(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) =>
      e.key === "Escape" && (e.preventDefault(), close());
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Make sure the whole card is on screen when it opens.
  useEffect(() => {
    if (open) panelRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [open]);

  // Keep keyboard focus on the active day after arrow keys or opening.
  useEffect(() => {
    if (!open || !moveFocus.current) return;
    moveFocus.current = false;
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${dayKey(focusDay)}"]`)?.focus({ preventScroll: true });
  }, [open, focusDay, view]);

  const pickDay = (d: Date) => {
    if (isBlocked(d)) return;
    const [h, m] = selected
      ? [selected.getHours(), selected.getMinutes()]
      : defaultTimeFor(d, new Date());
    onChange(format(new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m)));
    setFocusDay(d);
    if (d.getMonth() !== view.getMonth()) setView(d);
  };

  const setTime = (h: number, m: number) => {
    const base = selected ?? (focusDay && !isBlocked(focusDay) ? focusDay : startOfDay(new Date()));
    onChange(format(new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, m)));
  };
  const hour = selected?.getHours() ?? null;
  const minute = selected?.getMinutes() ?? null;
  const stepHour = (n: number) => setTime(((hour ?? 9) + n + 24) % 24, minute ?? 0);
  const stepMinute = (n: number) => {
    const total = (hour ?? 9) * 60 + (minute ?? 0);
    const snapped =
      n > 0
        ? Math.floor(total / MINUTE_STEP) * MINUTE_STEP + MINUTE_STEP
        : Math.ceil(total / MINUTE_STEP) * MINUTE_STEP - MINUTE_STEP;
    const t = (snapped + 1440) % 1440;
    setTime(Math.floor(t / 60), t % 60);
  };

  const onGridKey = (e: KeyboardEvent) => {
    const moves: Record<string, () => Date> = {
      ArrowLeft: () => addDays(focusDay, -1),
      ArrowRight: () => addDays(focusDay, 1),
      ArrowUp: () => addDays(focusDay, -7),
      ArrowDown: () => addDays(focusDay, 7),
      Home: () => addDays(focusDay, -((focusDay.getDay() + 6) % 7)),
      End: () => addDays(focusDay, 6 - ((focusDay.getDay() + 6) % 7)),
      PageUp: () => addMonths(focusDay, -1),
      PageDown: () => addMonths(focusDay, 1),
    };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    const next = move();
    moveFocus.current = true;
    setFocusDay(next);
    if (next.getMonth() !== view.getMonth() || next.getFullYear() !== view.getFullYear())
      setView(next);
  };

  const today = new Date();
  const days = monthGrid(view);
  const monthTitle = view.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const prevMonthBlocked = !!minDay && new Date(view.getFullYear(), view.getMonth(), 0) < minDay;
  const tooEarly = !!(selected && min && selected < min);
  const display = selected
    ? selected.toLocaleString(undefined, {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <div className="relative text-sm font-bold">
      <span id={`${id}-label`}>{label}</span>
      <div className="relative mt-1.5 flex gap-1.5">
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-labelledby={`${id}-label ${id}-value`}
          onClick={() => (open ? close() : openPanel())}
          className={cx(
            "flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-[var(--radius-game)] border-2 bg-white px-3.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50",
            open ? "border-ink" : "border-line hover:border-periwinkle",
          )}
        >
          <CalendarIcon
            className={cx("size-5 flex-none", selected ? "text-brand" : "text-muted")}
          />
          <span
            id={`${id}-value`}
            className={cx(
              "min-w-0 flex-1 truncate",
              selected ? "font-semibold text-ink" : "font-medium text-muted",
            )}
          >
            {display ?? placeholder}
          </span>
        </button>
        {selected && !disabled && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="grid min-h-12 w-11 flex-none place-items-center rounded-[var(--radius-game)] text-muted hover:bg-lavender-2 hover:text-ink"
            aria-label={`Clear ${label.toLowerCase()}`}
          >
            ✕
          </button>
        )}

        {open && (
          <>
            {/* Phones: dim the page behind the bottom sheet */}
            <div className="fixed inset-0 z-40 bg-[#1e1e2c]/50 sm:hidden" aria-hidden="true" />
            <div
              ref={panelRef}
              role="dialog"
              aria-modal="false"
              aria-label={`${label}: choose a date and time`}
              className={cx(
                "z-50 bg-white text-ink shadow-[0_6px_0_rgba(30,30,44,0.18),0_18px_40px_rgba(30,30,44,0.25)]",
                "fixed inset-x-0 bottom-0 max-h-[92dvh] overflow-y-auto rounded-t-xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))]",
                "sm:absolute sm:inset-x-auto sm:left-0 sm:w-[21rem] sm:rounded-[var(--radius-game)] sm:border-2 sm:border-ink sm:p-4",
                dropUp
                  ? "sm:top-auto sm:bottom-full sm:mb-2"
                  : "sm:top-full sm:bottom-auto sm:mt-2",
              )}
            >
              {/* Month header */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setView(addMonths(view, -1))}
                  disabled={prevMonthBlocked}
                  aria-label="Previous month"
                  className="grid size-10 place-items-center rounded-[var(--radius-game)] border-2 border-line text-lg hover:bg-lavender-2 disabled:opacity-30"
                >
                  ‹
                </button>
                <p className="font-display text-base font-extrabold" aria-live="polite">
                  {monthTitle}
                </p>
                <button
                  type="button"
                  onClick={() => setView(addMonths(view, 1))}
                  aria-label="Next month"
                  className="grid size-10 place-items-center rounded-[var(--radius-game)] border-2 border-line text-lg hover:bg-lavender-2"
                >
                  ›
                </button>
              </div>

              {/* Days */}
              <div
                ref={gridRef}
                role="grid"
                aria-label={monthTitle}
                onKeyDown={onGridKey}
                className="mt-3"
              >
                <div
                  role="row"
                  className="grid grid-cols-7 text-center text-[0.7rem] font-bold tracking-wide text-muted uppercase"
                >
                  {WEEKDAYS.map((w) => (
                    <span role="columnheader" key={w} className="py-1">
                      {w}
                    </span>
                  ))}
                </div>
                {Array.from({ length: 6 }, (_, row) => (
                  <div role="row" key={row} className="grid grid-cols-7 gap-1 py-0.5">
                    {days.slice(row * 7, row * 7 + 7).map((d) => {
                      const inMonth = d.getMonth() === view.getMonth();
                      const isSel = !!selected && sameDay(d, selected);
                      const isToday = sameDay(d, today);
                      const blocked = isBlocked(d);
                      const focusable = sameDay(d, focusDay);
                      return (
                        <span role="gridcell" key={dayKey(d)} aria-selected={isSel}>
                          <button
                            type="button"
                            data-day={dayKey(d)}
                            tabIndex={focusable ? 0 : -1}
                            disabled={blocked}
                            onClick={() => pickDay(d)}
                            onFocus={() => !sameDay(d, focusDay) && setFocusDay(d)}
                            aria-label={d.toLocaleDateString(undefined, {
                              weekday: "long",
                              day: "numeric",
                              month: "long",
                              year: "numeric",
                            })}
                            aria-current={isToday ? "date" : undefined}
                            className={cx(
                              "relative grid h-10 w-full place-items-center rounded-[var(--radius-game)] text-sm tabular-nums transition-colors",
                              isSel
                                ? "press-3d bg-ink font-extrabold text-white"
                                : blocked
                                  ? "cursor-not-allowed text-muted/40"
                                  : inMonth
                                    ? "font-semibold text-ink hover:bg-lavender-2"
                                    : "font-medium text-muted/70 hover:bg-lavender-2",
                              isToday &&
                                !isSel &&
                                "font-extrabold text-brand ring-2 ring-brand/50 ring-inset",
                            )}
                          >
                            {d.getDate()}
                          </button>
                        </span>
                      );
                    })}
                  </div>
                ))}
              </div>

              {/* Time */}
              <div className="mt-4 border-t-2 border-line pt-4">
                <p className="text-xs font-bold tracking-wide text-muted uppercase">Time</p>
                <div className="mt-2 flex items-center justify-center gap-2">
                  <TimeSpinner label="Hour" value={hour} onStep={stepHour} />
                  <span
                    className="font-display text-2xl font-extrabold text-muted"
                    aria-hidden="true"
                  >
                    :
                  </span>
                  <TimeSpinner label="Minute" value={minute} onStep={stepMinute} />
                </div>
                <div
                  className="mt-3 grid grid-cols-5 gap-1.5"
                  role="group"
                  aria-label="Quick times"
                >
                  {QUICK_TIMES.map(([h, m]) => {
                    const on = hour === h && minute === m;
                    return (
                      <button
                        key={`${h}:${m}`}
                        type="button"
                        onClick={() => setTime(h, m)}
                        aria-pressed={on}
                        className={cx(
                          "min-h-9 rounded-[var(--radius-game)] text-xs font-bold tabular-nums",
                          on
                            ? "press-3d bg-purple text-white"
                            : "border-2 border-line bg-white text-ink hover:bg-lavender-2",
                        )}
                      >
                        {pad(h)}:{pad(m)}
                      </button>
                    );
                  })}
                </div>
                {tooEarly && (
                  <p role="alert" className="mt-3 text-center text-xs font-bold text-bad">
                    That time has already passed. Pick a later one.
                  </p>
                )}
              </div>

              {/* Footer */}
              <div className="mt-4 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onChange("");
                    close();
                  }}
                  className="min-h-10 rounded-[var(--radius-game)] px-3 text-sm font-bold text-muted hover:bg-lavender-2 hover:text-ink"
                >
                  Clear
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const t = startOfDay(new Date());
                      setView(t);
                      moveFocus.current = true;
                      setFocusDay(t);
                    }}
                    className="min-h-10 rounded-[var(--radius-game)] border-2 border-line px-3 text-sm font-bold hover:bg-lavender-2"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => close()}
                    className="press-3d min-h-10 rounded-[var(--radius-game)] bg-ink px-5 text-sm font-bold text-white hover:bg-ink-2"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Big two-digit box with − / + buttons; ↑/↓ also work when it has focus. */
function TimeSpinner({
  label,
  value,
  onStep,
}: {
  label: string;
  value: number | null;
  onStep: (n: number) => void;
}) {
  const btn =
    "grid size-10 place-items-center rounded-[var(--radius-game)] border-2 border-line text-lg font-bold hover:bg-lavender-2";
  return (
    <div className="flex items-center gap-1">
      <button type="button" className={btn} onClick={() => onStep(-1)} aria-label={`${label} down`}>
        −
      </button>
      <span
        role="spinbutton"
        tabIndex={0}
        aria-label={label}
        aria-valuenow={value ?? undefined}
        aria-valuetext={value === null ? "not set" : pad(value)}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp") (e.preventDefault(), onStep(1));
          if (e.key === "ArrowDown") (e.preventDefault(), onStep(-1));
        }}
        className="grid h-12 w-14 place-items-center rounded-[var(--radius-game)] bg-lavender-2 font-display text-2xl font-extrabold tabular-nums"
      >
        {value === null ? "--" : pad(value)}
      </span>
      <button type="button" className={btn} onClick={() => onStep(1)} aria-label={`${label} up`}>
        +
      </button>
    </div>
  );
}

function CalendarIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4.5" width="18" height="16.5" rx="2" />
      <path d="M3 9.5h18M8 2.5v4M16 2.5v4" />
      <path d="M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2" />
    </svg>
  );
}
