import "@/components/projects.css";
import { listProjects } from "@/services/projects";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/session";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { curriculumOutline } from "@/services/import-lessons";
import CurriculumEditor from "@/components/studio/CurriculumEditor";

export const dynamic = "force-dynamic";
export const metadata = { title: "Course editor · Studio" };

export default async function StudioCourse({
  params,
  searchParams,
}: {
  searchParams: Promise<{ edit?: string }>;
  params: Promise<{ id: string }>;
}) {
  const { user } = await requireRole("admin", "instructor");
  const { id } = await params;
  const course = await db.query.courses.findFirst({
    where: eq(schema.courses.id, id),
  });
  if (!course) notFound();
  const [modules, projects] = await Promise.all([
    curriculumOutline(db, id),
    listProjects(user, id),
  ]);
  return (
    <CurriculumEditor
      editDetails={(await searchParams).edit === "1"}
      course={course}
      modules={modules}
      projects={projects}
    />
  );
}
