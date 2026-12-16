import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { join } from "node:path";
import { apiSession, AuthError } from "@/lib/session";

export async function GET() {
  try {
    await apiSession();
    const path = join(process.cwd(), "desktop/release/Skilltimate-Exams.exe");
    const { size } = await stat(path);
    const stream = Readable.toWeb(
      createReadStream(path),
    ) as ReadableStream<Uint8Array>;
    return new Response(stream, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Cache-Control": "private, no-store",
        "Content-Disposition": 'attachment; filename="Skilltimate-Exams-Setup.exe"',
        "Content-Length": String(size),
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
