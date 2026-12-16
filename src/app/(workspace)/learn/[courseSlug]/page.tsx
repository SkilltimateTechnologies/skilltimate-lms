import { canPreviewContent } from "@/lib/test-student";
import "@/components/projects.css";
import { listProjects } from "@/services/projects";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { classroom } from "@/services/learning";
import LessonView from "@/components/players/LessonView";
import "./classroom.css";

export const dynamic = "force-dynamic";

export default async function CoursePage({
  params,
}: {
  params: Promise<{ courseSlug: string; lessonId?: string }>;
}) {
  const { courseSlug, lessonId } = await params;
  const { user } = await requireUser();
  const data = await classroom(user, courseSlug, lessonId);
  if (!data) notFound();
  const origin = process.env.BETTER_AUTH_URL
    ? new URL(process.env.BETTER_AUTH_URL).origin
    : undefined;
  return (
    <LessonView
      projects={await listProjects(user, data.course.id)}
      trackDraft={canPreviewContent(user)}
      data={data}
      origin={origin}
    />
  );
}