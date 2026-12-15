import { attemptRoute } from "../../../_helpers";
import { checkAnswer } from "@/services/exams";
export const POST = attemptRoute((user, body, params) =>
  checkAnswer(user, params.id, body?.questionId, body?.response),
);
