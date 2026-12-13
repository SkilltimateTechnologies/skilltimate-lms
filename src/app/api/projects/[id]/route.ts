import { requireUser, AuthError } from "@/lib/session";
import { downloadProject } from "@/services/projects";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { user } = await requireUser();
    const { fileName, archive } = await downloadProject(
      user,
      (await params).id,
    );
    return new Response(new Uint8Array(archive), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="project.zip"; filename*=UTF-8''${encodeURIComponent(fileName).replaceAll("(", "%28").replaceAll(")", "%29")}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
        "Content-Length": String(archive.length),
      },
    });
  } catch (e) {
    return new Response("Project unavailable.", {
      status: e instanceof AuthError ? e.status : 500,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
