import { recordSignal } from "@/services/exam-activity";
import { markPresence } from "@/services/monitor";
import { after, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { loginState } from "@/lib/session";
import { consumeTicket } from "@/services/assessment-ticket";
import {
  bindingCookie,
  acceptsLease,
  lease,
  cookieOptions,
} from "@/lib/exam-client";

export async function POST(req: Request) {
  const secret = process.env.BETTER_AUTH_SECRET;
  const res = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
  if (
    !secret ||
    req.headers.get("origin") !==
      new URL(process.env.BETTER_AUTH_URL || req.url).origin ||
    req.headers.get("content-type") !== "application/json" ||
    Number(req.headers.get("content-length")) > 1024
  )
    return new Response(null, { status: 403 });
  const body = await req.json().catch(() => null);
  if (body?.action === "end") {
    res.cookies.set(bindingCookie, "", { ...cookieOptions, maxAge: 0 });
    return res;
  }
  if (body?.secure !== true) return new Response(null, { status: 403 });
  const { session } = await loginState();
  const token = session?.session.token ?? null;
  if (body.action === "enter") {
    // Do not automatically promote a logged-in browser session.
    if (session || !(await consumeTicket(body.ticket)))
      return new Response(null, { status: 403 });
  } else if (
    body.action !== "refresh" ||
    !acceptsLease((await cookies()).get(bindingCookie)?.value, token, secret)
  )
    return new Response(null, { status: 403 });
  if (session?.user.role === "student") {
    // Presence must not slow down or invalidate a secure session refresh.
    after(async () => {
      const paper = body.paper;
      await Promise.all([
        markPresence(session.session.id, true),
        typeof paper?.id === "string" && paper.id.length <= 128
          ? recordSignal(
              session.user,
              paper.id,
              paper.opened === true ? "open" : "here",
              paper.offlineMs,
            )
          : Promise.resolve(),
      ]).catch(() => console.error("Client activity unavailable"));
    });
  }
  res.cookies.set(bindingCookie, lease(token, secret), cookieOptions);
  return res;
}
