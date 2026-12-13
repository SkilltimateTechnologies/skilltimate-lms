/** Measured from the persisted attempt start, never from the latest page load. */
export const MIN_EXAM_MINUTES = 20;
export const submissionOpensAt = (startedAt: number) =>
  startedAt + MIN_EXAM_MINUTES * 60_000;
// Older exam definitions can have a shorter duration. Only new attempts use this floor.
export const mockMinutes = (configured: number) =>
  Math.max(configured, MIN_EXAM_MINUTES);
