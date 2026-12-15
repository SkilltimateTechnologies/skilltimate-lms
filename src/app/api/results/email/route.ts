import { apiSession, AuthError } from "@/lib/session";
import { requestPracticeReport } from "@/services/report-email";

const headers = { "Cache-Control": "private, no-store" };
export async function POST(req: Request) {
  try {
    if (
      req.headers.get("origin") !==
      new URL(process.env.BETTER_AUTH_URL || req.url).origin
    )
      throw new AuthError("Origin not allowed", 403);
    if (
      req.headers.get("content-type") !== "application/json" ||
      Number(req.headers.get("content-length")) > 256
    )
      throw new AuthError("Invalid report request.", 400);
    const session = await apiSession(["student"]);
    const body = await req.json().catch(() => null);
    if (
      typeof body?.key !== "string" ||
      !/^[A-Za-z0-9_-]{43}$/.test(body.key) ||
      Object.keys(body).length !== 1
    )
      throw new AuthError("Invalid report request.", 400);
    const result = await requestPracticeReport(
      session.user,
      session.session.token,
      body.key,
    );
    return Response.json(result, { headers });
  } catch (error) {
    const known = error instanceof AuthError;
    return Response.json(
      {
        error: known
          ? error.message
          : "Could not request email. Try again later.",
      },
      { status: known ? error.status : 500, headers },
    );
  }
}
