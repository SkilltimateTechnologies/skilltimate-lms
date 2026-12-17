import { createHmac, timingSafeEqual } from "node:crypto";

// An expiring server lease is not device attestation. The desktop client applies the lock.
export const bindingCookie = "skilltimate-tat4";
// Seconds a pass stays valid without renewal (the client renews every 15 s). Long enough for a
// laptop to lose Wi-Fi for a few minutes and continue by itself; the paper stays hidden meanwhile.
export const ttl = 300;
export const cookieOptions = {
  httpOnly: true,
  path: "/",
  sameSite: "strict" as const,
  secure: process.env.BETTER_AUTH_URL?.startsWith("https:") ?? true,
};
export function lease(token: string | null, secret: string, now = Date.now()) {
  const mac = createHmac("sha256", secret)
    .update(JSON.stringify(["assessment-v4", token, now]))
    .digest("hex");
  return `${now}.${mac}`;
}
export function acceptsLease(
  value: string | undefined,
  token: string | null,
  secret = process.env.BETTER_AUTH_SECRET,
  now = Date.now(),
) {
  if (
    !secret ||
    !value ||
    value.length !== 78 ||
    !/^\d{13}\.[a-f0-9]{64}$/.test(value)
  )
    return false;
  const started = Number(value.slice(0, 13));
  if (
    started > now + 5000 ||
    started + ttl * 1000 <= now ||
    String(started).length !== 13
  )
    return false;
  return timingSafeEqual(
    Buffer.from(value),
    Buffer.from(lease(token, secret, started)),
  );
}
// LMS_EXAM_WEB=on lets students sit exams in an ordinary browser ("web"): no lock, and leaving
// the page is not recorded. Off, a student without the exam app only gets the download page.
export function examAccess(
  role: string | null | undefined,
  valid: boolean,
  web = process.env.LMS_EXAM_WEB === "on",
) {
  return valid
    ? "desktop"
    : role === "admin"
      ? "preview"
      : web
        ? "web"
        : "download";
}