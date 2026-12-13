// Retakes take priority over previous results. Group the exams, not individual scores.
export function groupExams<T extends { id: string }>(
  exams: T[],
  attempts: ReadonlyArray<{ examId: string; status: string }>,
) {
  const open = new Set<string>(),
    done = new Set<string>();
  for (const a of attempts) {
    (a.status === "in_progress" ? open : done).add(a.examId);
  }
  const groups: { active: T[]; available: T[]; finished: T[] } = {
    active: [],
    available: [],
    finished: [],
  };
  for (const exam of exams) {
    const key = open.has(exam.id)
      ? "active"
      : done.has(exam.id)
        ? "finished"
        : "available";
    groups[key].push(exam);
  }
  return groups;
}
