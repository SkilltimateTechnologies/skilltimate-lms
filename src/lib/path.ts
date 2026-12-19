type Step = { status: string | null; seen: number; finished?: number | null };
/**
 * Resume the lesson the student was last in, otherwise the earliest remaining lesson.
 * A finished lesson they opened again later counts as the one they were in; one they
 * have only just finished does not, so the course moves on.
 */
export function nextLesson<T extends Step>(lessons: T[]): T | undefined {
  let latest: T | undefined;
  let last: T | undefined;
  for (const step of lessons) {
    if (step.status === "started" && (!latest || step.seen > latest.seen))
      latest = step;
    if (step.seen > 0 && (!last || step.seen > last.seen)) last = step;
  }
  const gap = lessons.find((step) => step.status !== "completed");
  if (
    gap &&
    last?.status === "completed" &&
    last.finished != null &&
    last.seen > last.finished
  )
    return last;
  return latest ?? gap;
}
