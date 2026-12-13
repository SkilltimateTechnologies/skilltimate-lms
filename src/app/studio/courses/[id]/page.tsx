import { notFound } from "next/navigation";
import { requireRole } from "@/lib/session";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { curriculumOutline } from "@/services/import-lessons";
import CurriculumEditor from "@/components/studio/CurriculumEditor";

export const dynamic = "force-dynamic";
export const metadata = { title: "Course editor · Studio" };

export default async function StudioCourse({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("admin", "instructor");
  const { id } = await params;
  const course = await db.query.courses.findFirst({ where: eq(schema.courses.id, id) });
  if (!course) notFound();
  return <CurriculumEditor course={course} modules={await curriculumOutline(db, id)} />;
}

