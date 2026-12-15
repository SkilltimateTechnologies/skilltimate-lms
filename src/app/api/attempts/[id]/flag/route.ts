import { attemptRoute } from "../../../_helpers";
import { toggleFlag } from "@/services/exams";
export const POST = attemptRoute((user, body, params) =>
  toggleFlag(user, params.id, body?.questionId, body?.flagged),
);
