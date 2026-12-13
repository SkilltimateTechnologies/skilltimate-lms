import { db, schema as s } from "@/db";
import { requireUser } from "@/lib/session";
import { and, desc, eq, inArray } from "drizzle-orm";
import { myCourses } from "@/services/courses";
import Link from "next/link";
import { Search } from "lucide-react";
export const metadata = { title: "My notes" };
export default async function Notes({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { user } = await requireUser();
  const { q = "" } = await searchParams;
  const courses = await myCourses(user);
  const visible = courses.map((c) => c.course.id);
  const rows = visible.length
    ? await db
        .select({
          id: s.notes.id,
          text: s.notes.bodyMd,
          lesson: s.lessons.title,
          lessonId: s.lessons.id,
          course: s.courses.title,
          slug: s.courses.slug,
        })
        .from(s.notes)
        .innerJoin(s.lessons, eq(s.lessons.id, s.notes.lessonId))
        .innerJoin(s.modules, eq(s.modules.id, s.lessons.moduleId))
        .innerJoin(s.courses, eq(s.modules.courseId, s.courses.id))
        .where(and(eq(s.notes.userId, user.id), inArray(s.courses.id, visible)))
        .orderBy(desc(s.notes.createdAt))
    : [];
  const found = rows.filter((r) =>
    [r.course, r.lesson, r.text]
      .join(" ")
      .toLowerCase()
      .includes(String(q).trim().toLowerCase()),
  );
  return (
    <section className="reading">
      <h1>My notes</h1>
      <p className="mut">
        Only you can see these notes. Open a lesson to add or remove a note.
      </p>
      <form className="row">
        <input
          type="search"
          className="input"
          name="q"
          aria-label="Search notes"
          placeholder="Search by course, lesson or text"
          defaultValue={q}
        />
        <button className="btn">
          <Search size={17} />
          Search
        </button>
      </form>
      {found.map((r) => (
        <article className="noterow" key={r.id}>
          <small>{r.course}</small>
          <h2>
            <Link href={`/learn/${r.slug}/${r.lessonId}`}>{r.lesson}</Link>
          </h2>
          <p style={{ whiteSpace: "pre-wrap" }}>{r.text}</p>
        </article>
      ))}
      {!found.length && (
        <p>
          {q
            ? "No matching notes. "
            : "Take a note during a lesson to save it here. "}
          <Link href={q ? "/learn/notes" : "/learn"}>
            {q ? "Clear search" : "My learning"}
          </Link>
        </p>
      )}
    </section>
  );
}
