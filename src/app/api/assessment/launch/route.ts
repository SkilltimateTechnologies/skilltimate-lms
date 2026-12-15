import { issueTicket } from "@/services/assessment-ticket";
// This anonymous ticket is an entry hint, not a login. Bound memory and database writes.
let nextWindow = 0,
  issued = 0;
export async function POST(req: Request) {
  if (
    req.headers.get("x-skilltimate-launcher") !== "portable-2" ||
    req.headers.has("origin") ||
    req.headers.has("sec-fetch-site")
  )
    return new Response(null, { status: 403 });
  const now = Date.now();
  if (now >= nextWindow) {
    nextWindow = now + 60000;
    issued = 0;
  }
  if (++issued > 1500) return new Response(null, { status: 429 });
  return Response.json(
    { ticket: await issueTicket() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
