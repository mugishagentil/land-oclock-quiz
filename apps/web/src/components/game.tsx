import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { TILE_SHAPES, type TileShape } from "@loc/shared";
import { cx } from "./ui";

const SHAPE_PATHS: Record<TileShape, React.ReactNode> = {
  triangle: <path d="M12 3 23 21H1z" />,
  diamond: <path d="M12 1 23 12 12 23 1 12z" />,
  circle: <circle cx="12" cy="12" r="11" />,
  square: <rect x="2" y="2" width="20" height="20" />,
};
const SHAPE_LABEL: Record<TileShape, string> = { triangle: "Triangle", diamond: "Diamond", circle: "Circle", square: "Square" };
const TILE_BG = ["bg-tile-1", "bg-tile-2", "bg-tile-3", "bg-tile-4"] as const;

export function Shape({ shape, className }: { shape: TileShape; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cx("fill-current", className)}>
      {SHAPE_PATHS[shape]}
    </svg>
  );
}

/**
 * Text sizes that shrink as text gets longer, so a 200-character question and four
 * 100-character answers still fit on one phone screen without scrolling.
 */
export function questionTextClass(text: string) {
  const n = text.length;
  if (n <= 60) return "text-2xl sm:text-4xl";
  if (n <= 120) return "text-lg sm:text-3xl";
  return "text-base sm:text-2xl";
}
export type TileSize = "lg" | "md" | "sm";
export function tileSizeFor(answers: string[]): TileSize {
  const longest = Math.max(0, ...answers.map((a) => a.length));
  return longest <= 30 ? "lg" : longest <= 60 ? "md" : "sm";
}
/** Short answers sit 2×2 on phones too (like a game controller); long ones stack. */
export const tileGridFor = (answers: string[]) =>
  Math.max(0, ...answers.map((a) => a.length)) <= 18 ? "grid-cols-2" : "grid-cols-1 sm:grid-cols-2";

const TILE_TEXT: Record<TileSize, string> = {
  lg: "min-h-[4.25rem] gap-3 px-4 py-3 text-lg sm:min-h-28 sm:gap-4 sm:px-6 sm:text-2xl",
  md: "min-h-16 gap-3 px-4 py-3 text-base sm:min-h-24 sm:gap-4 sm:px-6 sm:text-xl",
  sm: "min-h-14 gap-3 px-3.5 py-2.5 text-sm leading-snug sm:min-h-24 sm:gap-4 sm:px-5 sm:text-lg",
};

/** Colour + shape + text. `position` (0–3) decides colour and shape, never the answer itself. */
export function AnswerTile({
  position,
  text,
  onClick,
  disabled,
  state = "idle",
  size = "lg",
}: {
  position: number;
  text: string;
  onClick?: () => void;
  disabled?: boolean;
  state?: "idle" | "picked" | "dim" | "right" | "wrong";
  size?: TileSize;
}) {
  const shape = TILE_SHAPES[position % 4]!;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={`${SHAPE_LABEL[shape]}: ${text}`}
      className={cx(
        "press-3d flex w-full items-center rounded-[var(--radius-game)] text-left font-bold text-white",
        TILE_TEXT[size],
        TILE_BG[position % 4],
        !disabled && "hover:brightness-110",
        state === "dim" && "opacity-30",
        state === "picked" && "ring-4 ring-white",
        state === "right" && "ring-4 ring-ok",
        state === "wrong" && "opacity-40",
        disabled && "cursor-default",
      )}
    >
      <Shape shape={shape} className={cx("flex-none drop-shadow-[0_2px_0_rgba(0,0,0,0.2)]", size === "sm" ? "size-6 sm:size-8" : "size-7 sm:size-10")} />
      <span className="min-w-0 break-words">{text}</span>
    </button>
  );
}

/**
 * Countdown from the server's servedAt. `skewMs` = serverNow − client now, so a wrong
 * phone clock doesn't change the timer. Calls onExpire once at 0.
 */
export function useCountdown(servedAt: string, limitSec: number, skewMs: number, onExpire: () => void) {
  const end = new Date(servedAt).getTime() + limitSec * 1000;
  const remaining = () => Math.max(0, end - (Date.now() + skewMs));
  const [left, setLeft] = useState(remaining);
  useEffect(() => {
    let fired = false;
    const tick = () => {
      const r = remaining();
      setLeft(r);
      if (r <= 0 && !fired) {
        fired = true;
        onExpire();
      }
    };
    tick();
    const t = setInterval(tick, 100);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [servedAt, limitSec, skewMs]);
  return left;
}

/** Round game timer: solid dark circle with the seconds, coral ring draining around it. */
export function Countdown({ leftMs, limitSec, className }: { leftMs: number; limitSec: number; className?: string }) {
  const secs = Math.ceil(leftMs / 1000);
  const frac = leftMs / (limitSec * 1000);
  const r = 46;
  const c = 2 * Math.PI * r;
  const low = secs <= 5 && secs > 0;
  return (
    <div className={cx("relative size-24 flex-none sm:size-28", low && "animate-pulse", className)} role="timer" aria-label={`${secs} seconds left`}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        <circle cx="50" cy="50" r="50" fill="var(--color-game-night)" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={low ? "var(--color-bad)" : "var(--color-brand)"}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - frac)}
          style={{ transition: "stroke-dashoffset 100ms linear" }}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center font-display text-[2.2em] font-extrabold tabular-nums">
        {secs}
      </span>
    </div>
  );
}

export function Pill({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cx("rounded-full bg-game-night px-4 py-1.5 text-sm font-bold tabular-nums shadow-[0_2px_0_rgba(0,0,0,0.2)]", className)}>
      {children}
    </span>
  );
}

export function JoinQr({ url, size = 168 }: { url: string; size?: number }) {
  return (
    <div className="rounded-[var(--radius-game)] bg-white p-2.5 leading-none">
      <QRCodeSVG value={url} size={size} fgColor="#1E1E2C" bgColor="#FFFFFF" level="M" marginSize={0} title="Scan to join" />
    </div>
  );
}

export const joinUrl = (code: string) => `${window.location.origin}/q/${code}`;

/** Same as Shape but sized and coloured as a small icon (cycles through the 4 tile colours). */
const SHAPE_TEXT = ["text-tile-1", "text-tile-2", "text-tile-3", "text-tile-4"] as const;
export function ShapeIcon({ index, className }: { index: number; className?: string }) {
  return <Shape shape={TILE_SHAPES[index % 4]!} className={cx("size-6 flex-none", SHAPE_TEXT[index % 4], className)} />;
}

/** The four shapes in a row: used for empty states and the upload drop zone. */
export function ShapeRow({ className }: { className?: string }) {
  return (
    <div className={cx("flex items-center justify-center gap-2", className)} aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <ShapeIcon key={i} index={i} className="size-7" />
      ))}
    </div>
  );
}

/** "Join at <site> | Quiz code | QR": used on the projector and the trainer's quiz page. */
export function LobbyCard({ url, code, qrSize = 132 }: { url: string; code: string; qrSize?: number }) {
  return (
    <section className="game-card grid overflow-hidden md:grid-cols-[1fr_auto_auto]">
      <div className="min-w-0 px-6 py-5">
        <p className="text-sm font-bold text-muted">Join at</p>
        <p className="font-display text-xl font-extrabold break-all sm:text-3xl">
          {url.replace(/^https?:\/\//, "").replace(/\/q\/.*$/, "")}
        </p>
      </div>
      <div className="border-line px-6 py-5 md:border-l-2">
        <p className="text-sm font-bold text-muted">Quiz code</p>
        <p className="font-display text-5xl leading-none font-extrabold tracking-[0.08em] sm:text-7xl">{code}</p>
      </div>
      <div className="hidden items-center border-l-2 border-line px-5 md:flex">
        <JoinQr url={url} size={qrSize} />
      </div>
    </section>
  );
}

/** The "Scoreboard" title chip. */
export function ScoreboardTitle({ children = "Scoreboard" }: { children?: React.ReactNode }) {
  return <h2 className="game-card inline-block px-8 py-2.5 text-xl font-extrabold sm:text-2xl">{children}</h2>;
}

/** One chunky scoreboard row. The leader is coral; everyone else is white. */
export function ScoreBar({
  rank,
  name,
  detail,
  score,
  leader = false,
  ...rest
}: {
  rank: number;
  name: string;
  detail?: React.ReactNode;
  score: number;
  leader?: boolean;
} & React.HTMLAttributes<HTMLLIElement>) {
  return (
    <li
      {...rest}
      className={cx(
        "press-3d grid grid-cols-[2.5rem_1fr_auto] items-center gap-4 rounded-[var(--radius-game)] px-5 py-3.5 font-bold sm:grid-cols-[2.5rem_1fr_auto_auto] sm:py-4",
        leader ? "bg-brand text-white" : "bg-white text-ink",
        rest.className,
      )}
    >
      <span className="text-center font-display text-2xl font-extrabold">{rank}</span>
      <span className="truncate text-lg sm:text-xl">{name}</span>
      <span className={cx("hidden text-sm font-semibold sm:inline", leader ? "text-white/85" : "text-muted")}>{detail}</span>
      <span className="font-display text-xl font-extrabold tabular-nums sm:text-2xl">{score.toLocaleString()}</span>
    </li>
  );
}

/** Small, non-clickable answer tile for previews and stats. Marks the correct answer with ✓. */
export function MiniTile({ position, text, correct = false }: { position: number; text: string; correct?: boolean }) {
  const shape = TILE_SHAPES[position % 4]!;
  return (
    <div
      className={cx(
        "flex min-h-11 items-center gap-2.5 rounded-[var(--radius-game)] px-3 py-2 text-sm font-bold text-white shadow-[inset_0_-3px_0_rgb(0_0_0/0.2)]",
        TILE_BG[position % 4],
        !correct && "opacity-75",
      )}
    >
      <Shape shape={shape} className="size-4 flex-none" />
      <span className="min-w-0 flex-1 break-words">{text}</span>
      {correct && (
        <span className="grid size-6 flex-none place-items-center rounded-full bg-white text-sm font-black text-ok" aria-label="Correct answer">
          ✓
        </span>
      )}
    </div>
  );
}
