export const DEFAULT_EXAM_MINUTES = 45;
export const MAX_EXAM_MINUTES = 1440;
export const MIN_SUBMISSION_PERCENT = 30;

export const validDuration = (minutes: number) =>
  Number.isInteger(minutes) && minutes >= 1 && minutes <= MAX_EXAM_MINUTES;

// Legacy practice sets could store zero instead of specifying a duration.
export const examMinutes = (minutes: number) =>
  validDuration(minutes) ? minutes : DEFAULT_EXAM_MINUTES;

const waitMs = (durationMs: number) =>
  Math.ceil((durationMs * MIN_SUBMISSION_PERCENT) / 100);

// Both timestamps belong to the attempt: editing an exam cannot move the unlock time.
export function submissionOpensAt(attempt: {
  startedAt: number;
  deadlineAt: number;
}) {
  return attempt.startedAt + waitMs(attempt.deadlineAt - attempt.startedAt);
}

export function submissionDelayLabel(minutes: number) {
  const seconds = Math.ceil(waitMs(minutes * 60_000) / 1000);
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return [mins && `${mins} min`, secs && `${secs} sec`]
    .filter(Boolean)
    .join(" ");
}

const ist = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});
export function examDate(ms: number) {
  return ist.format(ms).replace(",", "");
}
export function scheduleLabel(start: number | null, end: number | null) {
  if (!start || !end) return "Not scheduled";
  const a = examDate(start),
    b = examDate(end);
  return `${a} – ${a.slice(0, -5) === b.slice(0, -5) ? b.slice(-5) : b} IST`;
}
export function istField(ms: number | null | undefined) {
  return ms ? new Date(ms + 330 * 60000).toISOString().slice(0, 16) : "";
}
export function fromIST(value: string) {
  if (!value) return null;
  const ms = Date.parse(value + ":00+05:30");
  return Number.isFinite(ms) && istField(ms) === value ? ms : null;
}
// Some older timed papers carried the practice label. Their fixed window still wins.
export function isPractice(paper: {
  mode: string;
  startsAt: number | null;
  endsAt: number | null;
}) {
  return (
    paper.mode === "practice" &&
    paper.startsAt === null &&
    paper.endsAt === null
  );
}

export function examCountdown(start: number, end: number, now: number) {
  if (now >= end) return "Ended";
  const upcoming = now < start;
  const left = (upcoming ? start : end) - now;
  const unit = (count: number, name: string) =>
    `${count} ${name}${count === 1 ? "" : "s"}`;
  const total = Math.ceil(left / 60_000);
  const hours = Math.floor(total / 60),
    minutes = total % 60;
  const time =
    left < 60_000
      ? unit(Math.ceil(left / 1000), "second")
      : [hours && unit(hours, "hour"), minutes && unit(minutes, "minute")]
          .filter(Boolean)
          .join(" ");
  return `${upcoming ? "Starts in" : "Live now · Ends in"} ${time}`;
}
