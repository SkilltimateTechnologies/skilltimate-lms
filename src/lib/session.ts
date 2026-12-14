import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";
import { needsSetup } from "./student-setup";

// Keep the limited sign-in usable only for first-password setup and sign-out.
export const loginState = cache(async () => {
  const session = await auth.api.getSession({ headers: await headers() });
  return { session, pending: session ? await needsSetup(session.user) : false };
});
export async function getSession() {
  const { session, pending } = await loginState();
  if (pending) redirect("/first-password");
  return session;
}
export async function apiSession(roles?: string[], setupOnly = false) {
  const { session, pending } = await loginState();
  if (!session) throw new AuthError("Sign in required", 401);
  if (pending !== setupOnly)
    throw new AuthError(
      pending
        ? "Set a personal password first."
        : "Password setup is not required.",
      403,
    );
  if (roles && !roles.includes(session.user.role as string))
    throw new AuthError("Forbidden", 403);
  return session;
}
// Page guards redirect even when a cached layout doesn't run. APIs use apiSession.
export async function requireUser() {
  const s = await getSession();
  if (!s) redirect("/");
  return s;
}

export async function requireRole(...roles: string[]) {
  const s = await requireUser();
  if (!roles.includes(s.user.role as string)) redirect("/learn");
  return s;
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
