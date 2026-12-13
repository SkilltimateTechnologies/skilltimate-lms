type Step = { status: string | null; seen: number };
/** Resume a lesson left open, otherwise the earliest remaining lesson. */
export function nextLesson<T extends Step>(lessons: T[]): T | undefined {
  let latest: T | undefined;
  for (const step of lessons) {
    if (step.status === "started" && (!latest || step.seen > latest.seen))
      latest = step;
  }
  return latest ?? lessons.find((step) => step.status !== "completed");
}
