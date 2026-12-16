import { route } from "@/app/api/_helpers";
import { recordSignal } from "@/services/exam-activity";
import { AuthError } from "@/lib/session";
export const POST = route(
  async (user, body, params) => {
    if (!["left", "away", "offline", "interrupted"].includes(body?.kind))
      throw new AuthError("Invalid exam event", 422);
    await recordSignal(user, params.id, body.kind);
  },
  { roles: ["student"], sensitive: true, exam: true },
);
