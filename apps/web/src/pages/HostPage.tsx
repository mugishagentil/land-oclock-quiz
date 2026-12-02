import { useLayoutEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import type { LeaderboardResponse } from "@loc/shared";
import { ApiError } from "../api/client";
import { useLeaderboard, useMe, usePublicQuiz, useQuizzes, useUpdateQuiz } from "../api/hooks";
import { joinUrl, LobbyCard, Pill, ScoreBar, ScoreboardTitle } from "../components/game";
import { copyText, useToast } from "../components/toast";
import { Button, cx, PlayShell, Spinner } from "../components/ui";

/** Projector screen: join link + QR, live leaderboard, podium. Controls appear for the signed-in owner. */
export function HostPage() {
  const code = (useParams().code ?? "").toUpperCase();
  const quiz = usePublicQuiz(code);
  const lb = useLeaderboard(code, !quiz.isError);
  const me = useMe();
  const myQuizzes = useQuizzes(!!me.data);
  const mine = me.data ? myQuizzes.data?.find((q) => q.code === code) : undefined;
  const [podium, setPodium] = useState(false);
  const toast = useToast();
  const url = joinUrl(code);

  if (quiz.isError) {
    const notFound = quiz.error instanceof ApiError && quiz.error.status === 404;
    return (
      <PlayShell>
        <div className="grid flex-1 place-items-center px-4 text-center">
          <h1 className="text-3xl font-bold">{notFound ? "Quiz not found" : quiz.error.message}</h1>
        </div>
      </PlayShell>
    );
  }
  if (quiz.isPending) {
    return <PlayShell><div className="grid flex-1 place-items-center"><Spinner /></div></PlayShell>;
  }

  const data = lb.data;
  const status = data?.status ?? quiz.data.status;

  return (
    <PlayShell
      right={mine && <Link to={`/dashboard/quizzes/${mine.id}`} className="text-sm font-semibold text-white/70 hover:text-white">Quiz details →</Link>}
    >
      <div className="mx-auto w-full max-w-6xl px-4 pb-12">
        <LobbyCard url={url} code={code} />

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Pill>{data?.total ?? 0} {data?.total === 1 ? "player" : "players"}</Pill>
          <Pill>{data?.finishedCount ?? 0} of {data?.total ?? 0} finished</Pill>
          <Pill className={status === "OPEN" ? "bg-ok" : "bg-bad"}>{status === "OPEN" ? "Open for players" : "Closed"}</Pill>
          {mine && <HostControls id={mine.id} status={status} onCopy={() => copyText(url, toast)} onPodium={() => setPodium(true)} hasPlayers={!!data?.total} />}
        </div>

        <div className="mt-8 mb-4 flex justify-center">
          <ScoreboardTitle />
        </div>
        <p className="mb-3 text-center text-sm font-semibold text-white/80">{quiz.data.title}</p>
        {data && data.players.length > 0 ? (
          <Leaderboard data={data} />
        ) : (
          <div className="rounded-[var(--radius-game)] bg-game-night/70 px-4 py-12 text-center text-lg font-bold text-white/85">Waiting for players to join…</div>
        )}
      </div>
      {podium && data && <Podium players={data.players.slice(0, 3)} onClose={() => setPodium(false)} />}
    </PlayShell>
  );
}

function HostControls({
  id,
  status,
  onCopy,
  onPodium,
  hasPlayers,
}: {
  id: string;
  status: string;
  onCopy: () => void;
  onPodium: () => void;
  hasPlayers: boolean;
}) {
  const update = useUpdateQuiz(id);
  const toast = useToast();
  return (
    <div className="flex flex-wrap gap-2 sm:ml-auto">
      <Button onClick={onCopy}>Copy link</Button>
      <Button variant="light" onClick={onPodium} disabled={!hasPlayers}>Show podium</Button>
      <Button
       
        variant="dark"
        disabled={update.isPending}
        onClick={() =>
          update.mutate(
            { status: status === "OPEN" ? "CLOSED" : "OPEN" },
            { onSuccess: (q) => toast(q.status === "OPEN" ? "Quiz reopened" : "Quiz closed: no new answers") },
          )
        }
      >
        {status === "OPEN" ? "Close quiz" : "Reopen quiz"}
      </Button>
    </div>
  );
}

/** Top 10 with a FLIP animation when places change. */
function Leaderboard({ data }: { data: LeaderboardResponse }) {
  const listRef = useRef<HTMLOListElement>(null);
  const prevTops = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    const items = [...(listRef.current?.children ?? [])] as HTMLElement[];
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const el of items) {
      const key = el.dataset.key!;
      const top = el.getBoundingClientRect().top;
      const before = prevTops.current.get(key);
      if (!reduce) {
        if (before === undefined) el.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 300 });
        else if (before !== top) el.animate([{ transform: `translateY(${before - top}px)` }, { transform: "none" }], { duration: 450, easing: "cubic-bezier(.2,.8,.2,1)" });
      }
      prevTops.current.set(key, top);
    }
  }, [data]);

  return (
    <ol ref={listRef} className="mx-auto flex max-w-4xl flex-col gap-2">
      {data.players.map((p, i) => (
        <ScoreBar
          key={p.nickname}
          data-key={p.nickname}
          rank={i + 1}
          name={p.nickname}
          detail={p.finished ? "Finished" : `${p.progress} / ${data.questionCount}`}
          score={p.score}
          leader={i === 0}
        />
      ))}
    </ol>
  );
}

function Podium({ players, onClose }: { players: LeaderboardResponse["players"]; onClose: () => void }) {
  const [shown, setShown] = useState(0); // reveal 3rd, then 2nd, then 1st
  useLayoutEffect(() => {
    const ts = [300, 1500, 2900].map((d, i) => setTimeout(() => setShown(i + 1), d));
    return () => ts.forEach(clearTimeout);
  }, []);
  const place = (rank: 1 | 2 | 3) => {
    const p = players[rank - 1];
    const visible = shown >= 4 - rank;
    const height = rank === 1 ? "h-56" : rank === 2 ? "h-40" : "h-28";
    const color = rank === 1 ? "bg-brand text-white" : rank === 2 ? "bg-periwinkle text-white" : "bg-warn text-ink";
    return (
      <div className={cx("flex flex-1 flex-col items-center gap-2 transition-all duration-500", visible ? "opacity-100" : "translate-y-8 opacity-0")}>
        {p && (
          <p className="game-card px-3 py-2 text-center font-display text-lg font-extrabold break-words sm:text-2xl">
            {p.nickname}
            <span className="block text-sm font-semibold text-muted">{p.score.toLocaleString()} pts</span>
          </p>
        )}
        <div className={cx("press-3d flex w-full justify-center rounded-t-[var(--radius-game)] pt-4 font-display text-5xl font-extrabold", height, color)}>{rank}</div>
      </div>
    );
  };
  return (
    <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-8 bg-game px-4" role="dialog" aria-label="Podium">
      <img src="/logo-on-dark.png" alt="Land O'clock" className="h-6" />
      <div className="flex w-full max-w-3xl items-end gap-3">
        {place(2)}
        {place(1)}
        {place(3)}
      </div>
      <Button variant="light" onClick={onClose}>Close</Button>
    </div>
  );
}
