import { campusSignIn } from "@/lib/campus-signin";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  acceptsLease,
  bindingCookie,
  lease,
  cookieOptions,
} from "@/lib/exam-client";
import { isStarter } from "@/lib/student-starter";
import { auth } from "@/lib/auth";
import { toNextJsHandler } from "better-auth/next-js";
import { loginState } from "@/lib/session";
const handlers = toNextJsHandler(auth);
// The client needs only these endpoints. Student creation and password resets go through Studio.
function unavailable() {
  return Response.json({ message: "Not available." }, { status: 404 });
}
export function GET(req: Request) {
  return new URL(req.url).pathname === "/api/auth/get-session"
    ? handlers.GET(req)
    : unavailable();
}
export async function POST(req: Request) {
  const path = new URL(req.url).pathname;
  let username = "";
  if (
    path === "/api/auth/sign-in/email" ||
    path === "/api/auth/change-password"
  ) {
    if (Number(req.headers.get("content-length")) > 16384)
      return Response.json({ message: "Request too large." }, { status: 413 });
    const fields = await req
      .clone()
      .json()
      .catch(() => null);
    if (path === "/api/auth/sign-in/email") {
      if (typeof fields?.email !== "string" || !fields.email.trim() || fields.email.length > 320)
        return Response.json({ message: "Enter your full username." }, { status: 400 });
      username = fields.email;
    }
    if (
      path === "/api/auth/sign-in/email" &&
      isStarter(fields?.password) &&
      !(
        typeof fields.email === "string" &&
        /^demo(?:[1-9]|1[0-9]|2[0-5])@skilltimate\.com$/i.test(
          fields.email.trim(),
        )
      )
    ) {
      return Response.json(
        {
          message:
            "Sign in with your individual temporary password, or your personal password if you’ve already changed it.",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (path === "/api/auth/change-password" && isStarter(fields?.newPassword))
      return Response.json(
        { message: "Choose a personal password." },
        { status: 422 },
      );
  }
  if (path === "/api/auth/change-password") {
    const { session, pending } = await loginState();
    if (!session || pending)
      return Response.json(
        { message: "Set your personal password first." },
        { status: 403 },
      );
  } else if (
    ![
      "/api/auth/sign-in/email",
      "/api/auth/sign-out",
      "/api/auth/get-session",
    ].includes(path)
  )
    return unavailable();
  // An ordinary web login never gets assessment privileges. Reject the retired header-only client.
  if (
    path === "/api/auth/sign-in/email" &&
    req.headers.has("x-skilltimate-exam")
  )
    return Response.json(
      { message: "Download the new portable app from Learn → Exams." },
      { status: 403 },
    );
  if (username) return campusSignIn(username, () => handleAuth(req, path));
  return handleAuth(req, path);
}

async function handleAuth(req: Request, path: string) {
  const current = (await cookies()).get(bindingCookie)?.value;
  if (
    !current ||
    !["/api/auth/sign-in/email", "/api/auth/sign-out"].includes(path)
  )
    return handlers.POST(req);
  const signIn = path === "/api/auth/sign-in/email";
  const secret = process.env.BETTER_AUTH_SECRET;
  if (signIn && (!secret || !acceptsLease(current, null, secret)))
    return Response.json(
      { message: "Exam session expired. Reopen Skilltimate Exams." },
      { status: 403 },
    );
  const response = await handlers.POST(req);
  if (!response.ok) return response;
  const next = new NextResponse(response.body, {
    status: response.status,
    headers: response.headers,
  });
  if (signIn && secret) {
    const { token } = await next.clone().json();
    if (typeof token !== "string" || !token) return unavailable();
    next.cookies.set(bindingCookie, lease(token, secret), cookieOptions);
  } else next.cookies.set(bindingCookie, "", { ...cookieOptions, maxAge: 0 });
  next.headers.set("Cache-Control", "private, no-store");
  return next;
}
