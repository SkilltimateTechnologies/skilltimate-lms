import { examGate } from "@/lib/exam-gate";
import { NextResponse } from "next/server";
import { AuthError, apiSession } from "@/lib/session";

type Handler = (
  user: { id: string; role?: string | null },
  body: any,
  params: Record<string, string>,
) => Promise<unknown>;

export function route(
  handler: Handler,
  opts: {
    roles?: string[];
    setupOnly?: boolean;
    sensitive?: boolean;
    exam?: boolean;
  } = {},
) {
  return async (
    req: Request,
    ctx: { params: Promise<Record<string, string>> },
  ) => {
    try {
      if (req.method !== "GET") {
        const origin = req.headers.get("origin");
        if (
          origin &&
          origin !== new URL(process.env.BETTER_AUTH_URL || req.url).origin
        )
          throw new AuthError("Origin not allowed", 403);
        if (
          req.method !== "DELETE" &&
          !req.headers
            .get("content-type")
            ?.toLowerCase()
            .startsWith("application/json")
        )
          throw new AuthError("Expected JSON", 415);
        if (Number(req.headers.get("content-length")) > 8_388_608)
          throw new AuthError(
            "File too large. Split the import into smaller batches.",
            413,
          );
      }
      if (
        opts.sensitive &&
        req.headers.get("origin") !==
          new URL(process.env.BETTER_AUTH_URL || req.url).origin
      )
        throw new AuthError("Origin not allowed", 403);
      const session = await apiSession(opts.roles, opts.setupOnly);
      if (
        opts.exam &&
        (await examGate(session, new URL(req.url).pathname, req.method)) ===
          "download"
      )
        throw new AuthError("Open Skilltimate Exams on your PC.", 403);
      const body =
        req.method === "GET" ? {} : await req.json().catch(() => ({}));
      const params = ctx?.params
        ? await Promise.resolve(ctx.params).catch(() => ({}))
        : {};
      const data = await handler(session.user as never, body, params ?? {});
      return NextResponse.json(
        data ?? { ok: true },
        opts.sensitive || opts.exam
          ? { headers: { "Cache-Control": "private, no-store" } }
          : undefined,
      );
    } catch (e) {
      if (e instanceof AuthError)
        return NextResponse.json({ error: e.message }, { status: e.status });
      if (!opts.sensitive) console.error(e);
      return NextResponse.json(
        { error: "Something went wrong" },
        { status: 500 },
      );
    }
  };
}

export function attemptRoute(handler: Handler) {
  return route(handler, { exam: true });
}
