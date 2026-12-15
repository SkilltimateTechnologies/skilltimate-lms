import { apiSession, AuthError } from "@/lib/session";
import { markPresence } from "@/services/monitor";
export async function POST(request: Request) {
  if (
    request.headers.get("origin") !==
    new URL(process.env.BETTER_AUTH_URL || request.url).origin
  )
    return new Response(null, { status: 403 });
  try {
    const session = await apiSession(["student"]);
    await markPresence(session.session.id, false);
    return new Response(null, { status: 204 });
  } catch (error) {
    return new Response(null, {
      status: error instanceof AuthError ? error.status : 503,
    });
  }
}
