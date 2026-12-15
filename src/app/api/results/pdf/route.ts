import { apiSession, AuthError } from "@/lib/session";
import { resultKey } from "@/lib/result-key";
import { getResult, listMyResults } from "@/services/exams";
import { answerPdf } from "@/services/answer-pdf";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
function deny(status: number) {
  return new Response(null, { headers, status });
}
export async function POST(req: Request) {
  try {
    if (
      req.headers.get("origin") !==
      new URL(process.env.BETTER_AUTH_URL || req.url).origin
    )
      return deny(403);
    if (
      req.headers.get("content-type") !== "application/json" ||
      Number(req.headers.get("content-length")) > 256
    )
      return deny(400);
    const session = await apiSession();
    const body = await req.json().catch(() => null);
    if (typeof body?.key !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(body.key))
      return deny(400);
    const results = await listMyResults(session.user);
    const match = results.find(
      (row) => resultKey(session.session.token, row.id) === body.key,
    );
    if (!match) return deny(404);
    const report = await getResult(session.user, match.id);
    if (report.reviewAt) return deny(403);
    const bytes = await answerPdf(report, session.user.name);
    return new Response(new Uint8Array(bytes), {
      headers: {
        ...headers,
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="Skilltimate-Answers.pdf"',
      },
    });
  } catch (error) {
    return deny(error instanceof AuthError ? error.status : 500);
  }
}
