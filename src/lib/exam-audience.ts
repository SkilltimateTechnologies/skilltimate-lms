// One assignment per exam. Keep the legacy single-batch FK; an array in the
// audience column represents an explicit set, never all or future batches.
export function examAudience(
  exam?: { audience: string; batchId: string | null } | null,
) {
  if (!exam) return { mode: "batch", ids: [] as string[] };
  if (exam.audience === "everyone" || exam.audience === "course")
    return { mode: exam.audience, ids: [] as string[] };
  if (exam.audience === "batch")
    return { mode: "batch", ids: exam.batchId ? [exam.batchId] : [] };
  try {
    const ids: unknown = JSON.parse(exam.audience);
    if (Array.isArray(ids) && ids.every((v) => typeof v === "string"))
      return { mode: "batch", ids: ids as string[] };
  } catch {
    /* Unknown access settings require an explicit selection. */
  }
  return { mode: "batch", ids: [] as string[] };
}
