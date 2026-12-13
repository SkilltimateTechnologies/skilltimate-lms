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
