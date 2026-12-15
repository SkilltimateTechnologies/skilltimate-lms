import { route } from "../../_helpers";
import { monitor } from "@/services/monitor";
import { AuthError } from "@/lib/session";
export const POST = route(
  (user, body) => {
    if (typeof body?.exam !== "string" || !body.exam || body.exam.length > 128)
      throw new AuthError("Choose an exam.", 422);
    return monitor(user, body.exam);
  },
  { roles: ["admin"], sensitive: true },
);
