import { cookies, headers } from "next/headers";
import type { Session } from "./auth";
import {
  bindingCookie,
  proofHeader,
  verifyClientProof,
  examAccess,
} from "./exam-client";

export async function examGate(session: Session, path: string, method = "GET") {
  const proof = (await headers()).get(proofHeader);
  const key = verifyClientProof(proof, method, path);
  return examAccess(
    session.user.role,
    session.session.token,
    key,
    (await cookies()).get(bindingCookie)?.value,
    process.env.BETTER_AUTH_SECRET,
  );
}
