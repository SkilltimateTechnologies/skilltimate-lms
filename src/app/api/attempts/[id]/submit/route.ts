import { attemptRoute } from "../../../_helpers";
import { submitAttempt } from "@/services/exams";
export const POST = attemptRoute((user, _b, params) =>
  submitAttempt(user, params.id),
);
