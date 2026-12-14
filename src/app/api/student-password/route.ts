import { after } from "next/server";
import { AuthError } from "@/lib/session";
import {
  finishStudentRecovery,
  requestStudentCode,
} from "@/services/student-passwords";
import { mailReady } from "@/services/zavu";

function reply(status: number, error?: string) {
  return Response.json(error ? { error } : { ok: true }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}
// Bound traffic on this anonymous route. Delivery and code attempts also have persistent per-account caps.
const windows = new Map<string, { until: number; count: number }>();
function allowed(req: Request) {
  const now = Date.now();
  const ip =
    req.headers.get("x-real-ip") ||
    req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "local";
  if (windows.size > 4096)
    for (const [k, v] of windows) if (v.until <= now) windows.delete(k);
  const key = ip.slice(0, 80);
  let window = windows.get(key);
  if (!window || window.until <= now) {
    if (windows.size > 8192) return false;
    window = { until: now + 60000, count: 0 };
    windows.set(key, window);
  }
  return ++window.count <= 120;
}
export async function POST(req: Request) {
  if (
    !process.env.BETTER_AUTH_URL ||
    req.headers.get("origin") !== new URL(process.env.BETTER_AUTH_URL).origin
  )
    return reply(403, "Origin not allowed.");
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return reply(415, "Expected JSON.");
  if (Number(req.headers.get("content-length")) > 4096)
    return reply(413, "Request too large.");
  if (!allowed(req)) return reply(429, "Wait a minute before trying again.");
  const body = await req.json().catch(() => null);
  const email =
    typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const purpose = body?.purpose;
  if (
    !/^\S+@[^@\s]+\.[^@\s]+$/.test(email) ||
    email.length > 254 ||
    !["first", "recovery"].includes(purpose)
  )
    return reply(422, "Enter your registered student email.");
  if (!mailReady())
    return reply(
      503,
      "Email verification is not connected yet. Ask your course administrator for a temporary password.",
    );
  if (body.action === "request") {
    // Return the same response before any lookup, including for unregistered and staff addresses.
    after(async () => {
      try {
        await requestStudentCode(email, purpose);
      } catch {
        console.error("Student verification email could not be sent.");
      }
    });
    return reply(202);
  }
  if (body.action !== "finish") return reply(422, "Invalid action.");
  try {
    await finishStudentRecovery({
      email,
      purpose,
      code: body.code,
      newPassword: body.newPassword,
    });
    return reply(200);
  } catch (e) {
    if (e instanceof AuthError && e.status === 422)
      return reply(422, e.message);
    if (e instanceof AuthError)
      return reply(
        403,
        "Invalid or expired code. Check your email or request a new code.",
      );
    return reply(503, "Please try again later.");
  }
}
