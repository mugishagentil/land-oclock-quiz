/**
 * Quiz schedule rules, shared by the API (which enforces them) and the web app (which shows them).
 * The stored status stays DRAFT / OPEN / CLOSED; "closed by the clock" and "scheduled" are worked
 * out from opensAt / closesAt, so they can never get out of step with the stored data.
 */
type Time = Date | string | null | undefined;
type ScheduledQuiz = { status: "DRAFT" | "OPEN" | "CLOSED"; archivedAt?: Time; opensAt?: Time; closesAt?: Time };

const ms = (t: Time) => (t ? new Date(t).getTime() : null);

/** DRAFT / OPEN / CLOSED as players experience it right now. */
export function effectiveStatus(q: ScheduledQuiz, now: Date | number = Date.now()): ScheduledQuiz["status"] {
  const t = typeof now === "number" ? now : now.getTime();
  if (q.archivedAt) return "CLOSED";
  const closes = ms(q.closesAt);
  if (q.status === "OPEN" && closes !== null && t >= closes) return "CLOSED";
  return q.status;
}

/** Published, but joining only starts at opensAt. */
export function isScheduled(q: ScheduledQuiz, now: Date | number = Date.now()): boolean {
  const t = typeof now === "number" ? now : now.getTime();
  const opens = ms(q.opensAt);
  return effectiveStatus(q, t) === "OPEN" && opens !== null && t < opens;
}
