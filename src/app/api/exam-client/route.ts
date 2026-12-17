import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { join } from "node:path";
import { apiSession, AuthError } from "@/lib/session";

const clients = {
  windows: {
    file: "Skilltimate-Exams.exe",
    name: "Skilltimate-Exams-Setup.exe",
    type: "application/octet-stream",
  },
  // This type is what makes a phone offer to install the file.
  android: {
    file: "Skilltimate-Exams.apk",
    name: "Skilltimate-Exams.apk",
    type: "application/vnd.android.package-archive",
  },
};

export async function GET(request: Request) {
  try {
    await apiSession();
    const android =
      new URL(request.url).searchParams.get("platform") === "android";
    const client = android ? clients.android : clients.windows;
    const path = join(process.cwd(), "desktop/release", client.file);
    const { size } = await stat(path);
    const stream = Readable.toWeb(
      createReadStream(path),
    ) as ReadableStream<Uint8Array>;
    return new Response(stream, {
      headers: {
        "Content-Type": client.type,
        "Cache-Control": "private, no-store",
        "Content-Disposition": `attachment; filename="${client.name}"`,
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
