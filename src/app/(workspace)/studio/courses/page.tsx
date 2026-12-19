import { StudioCourseList } from "@/components/CourseCard";
import { Library } from "lucide-react";
import { requireRole } from "@/lib/session";
import { db, schema } from "@/db";
import { sql, count, countDistinct, desc, eq } from "drizzle-orm";
import NewCourse from "@/components/studio/NewCourse";
import { courseBatchAccess } from "@/services/course-grants";
import "@/components/studio/give-access.css";
import "@/components/studio/curriculum.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Courses · Studio" };

export default async function StudioCourses({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const newCourse = (await searchParams).new === "1";
  await requireRole("admin", "instructor");
  const { courses, modules, lessons } = schema;
  const [rows, access] = await Promise.all([db
    .select({
      id: courses.id,
      title: courses.title,
      code: courses.certCode,
      status: courses.status,
      sections: countDistinct(modules.id),
      lessons: count(lessons.id),
      videos: sql<number>`sum(case when ${lessons.kind}='video' then 1 else 0 end)`,
    })
    .from(courses)
    .leftJoin(modules, eq(courses.id, modules.courseId))
    .leftJoin(lessons, eq(modules.id, lessons.moduleId))
    .groupBy(courses.id)
    .orderBy(desc(courses.createdAt)), courseBatchAccess()]);
  return (
    <div className="studio-library">
      <div className="shelf-title home-title">
        <h1>Courses</h1>
        <NewCourse key={String(newCourse)} initiallyOpen={newCourse} />
      </div>

      {!rows.length && (
        <div className="cr-empty">
          <Library />
          <h2>Create your first course</h2>
          <p>
            Start a draft, then paste video links or add lessons one at a time.
          </p>
        </div>
      )}
      <StudioCourseList courses={rows} access={access} />
    </div>
  );
}
