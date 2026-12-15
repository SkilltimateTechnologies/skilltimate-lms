import { attemptRoute } from "../_helpers";
import { startAttempt } from "@/services/exams";
export const POST = attemptRoute((user, body) =>
  startAttempt(user, body?.examId, user.role !== "admin"),
);
