import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { apiSession, AuthError } from "@/lib/session";

export async function GET() {
  try {
    await apiSession();
    const zip = await readFile(
      join(process.cwd(), "desktop/release/Skilltimate-Exams.zip"),
    );
    return new Response(new Uint8Array(zip), {
      headers: {
        "Content-Type": "application/zip",
        "Cache-Control": "private, no-store",
        "Content-Disposition": 'attachment; filename="Skilltimate-Exams.zip"',
        "Content-Length": String(zip.length),
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return new Response(
      e instanceof AuthError
        ? e.message
        : "Download unavailable. Contact your course administrator.",
      {
        status: e instanceof AuthError ? e.status : 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
