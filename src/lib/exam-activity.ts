export const activityLabels = {
  started: "Started exam",
  away: "Left exam window",
  left: "Left exam page",
  rejoined: "Rejoined exam",
  offline: "Device reported offline",
  missing: "Client check-ins stopped",
  restored: "Connection restored",
  submitted: "Submitted",
  auto_submitted: "Auto-submitted",
  reopened: "Reopened exam",
  interrupted: "Exam client interrupted",
} as const;
export type ExamEvent = { kind: keyof typeof activityLabels; at: number };
export type ExamAlert = "away" | "left" | "offline" | "missing" | "interrupted";
export const signalTimeout = 60_000;
