import { attemptRoute } from "../../_helpers";
import { getRunnerState } from "@/services/exams";
export const GET = attemptRoute((user, _b, params) =>
  getRunnerState(user, params.id),
);
