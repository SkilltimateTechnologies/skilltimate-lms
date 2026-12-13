import Link from "next/link";
import { ChevronRight, Library } from "lucide-react";
import { requireRole } from "@/lib/session";
import { db, schema } from "@/db";
import { count, countDistinct, desc, eq } from "drizzle-orm";
import NewCourse from "@/components/studio/NewCourse";
import "@/components/studio/curriculum.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Courses · Studio" };

export default async function StudioCourses({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const newCourse = (await searchParams).new === "1";
  await requireRole("admin", "instructor");
  const { courses, modules, lessons } = schema;
  const rows = await db.select({ id: courses.id, title: courses.title, code: courses.certCode,
    status: courses.status, sections: countDistinct(modules.id), items: count(lessons.id) })
    .from(courses).leftJoin(modules, eq(courses.id, modules.courseId))
    .leftJoin(lessons, eq(modules.id, lessons.moduleId)).groupBy(courses.id).orderBy(desc(courses.createdAt));
  return <div className="cr-root">
    <div className="main-head cr-split"><h1>Courses</h1><NewCourse key={String(newCourse)} initiallyOpen={newCourse} /></div>
    <div className="cr-outline">
      {!rows.length && <div className="cr-empty"><Library /><h2>Create your first course</h2>
        <p>Start a draft, then paste video links or add lessons one at a time.</p></div>}
      {rows.map(row => <Link className="cr-course" href={`/studio/courses/${row.id}`} key={row.id}>
        <strong className="cr-code">{row.code}</strong><strong>{row.title}</strong>
        <small>{row.sections} {row.sections === 1 ? "module" : "modules"} · {row.items} {row.items === 1 ? "lesson" : "lessons"}</small>
        <span className={row.status === "published" ? "cr-status cr-live" : "cr-status"}>{row.status}</span>
        <ChevronRight size={18} />
      </Link>)}
    </div>
  </div>;
}

