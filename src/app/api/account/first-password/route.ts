import { loginState } from "@/lib/session";
import { examGate } from "@/lib/exam-gate";
import { issueTicket } from "@/services/assessment-ticket";
import { route } from "../../_helpers";
import { finishSetup } from "@/services/student-passwords";
export const POST = route(
  async (user, body) => {
    const { session } = await loginState();
    const desktop = session && (await examGate(session)) === "desktop";
    const result = await finishSetup(user, body);
    // Setup revokes the old login. Only the verified client can re-enter Windows sign-in.
    if (!desktop) return result;
    return { ...result, ticket: await issueTicket().catch(() => null) };
  },
  {
    roles: ["student"],
    setupOnly: true,
    sensitive: true,
  },
);
