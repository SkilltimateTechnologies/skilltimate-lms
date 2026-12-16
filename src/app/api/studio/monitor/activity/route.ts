import { route } from "@/app/api/_helpers";
import { activityFor } from "@/services/exam-activity";
import { AuthError } from "@/lib/session";
export const POST = route(
  async (user, body) => {
    if (
      typeof body?.attemptId !== "string" ||
      !body.attemptId ||
      body.attemptId.length > 128
    )
      throw new AuthError("Choose a paper", 422);
    return { events: await activityFor(user, body.attemptId) };
  },
  { roles: ["admin"], sensitive: true },
);
