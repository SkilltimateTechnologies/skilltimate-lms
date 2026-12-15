// One durable delivery record per attempt. No email addresses, scores or answers in the log.
export function reportMailEnabled() {
  return process.env.LMS_REPORT_EMAIL === "on";
}
export function reportJob(userId: string, attemptId: string, release: number) {
  return {
    id: `exam-report:${attemptId}`,
    entity: "exam_report",
    entityId: attemptId,
    userId,
    action: "report_pending",
    detail: JSON.stringify({ due: release, tries: 0 }),
    createdAt: Date.now(),
  };
}
