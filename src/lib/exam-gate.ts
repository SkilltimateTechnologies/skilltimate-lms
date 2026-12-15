import { cookies } from "next/headers";
import type { Session } from "./auth";
import { bindingCookie, acceptsLease, examAccess } from "./exam-client";
export async function examGate(session: Session) {
  return examAccess(
    session.user.role,
    acceptsLease(
      (await cookies()).get(bindingCookie)?.value,
      session.session.token,
    ),
  );
}
