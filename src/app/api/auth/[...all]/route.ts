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
  return handlers.POST(req);
}
