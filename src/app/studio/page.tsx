import Link from "next/link";
import { db, schema as s } from "@/db";
import { count, desc, eq, sql } from "drizzle-orm";
import { requireRole } from "@/lib/session";
import {
  BookOpen,
  ChevronRight,
  FileCheck2,
  LibraryBig,
  Users,
  Plus,
} from "lucide-react";
export const metadata = { title: "Studio" };
export default async function Studio() {
  await requireRole("admin", "instructor");
  const [courses, recent, tally] = await Promise.all([
    db
      .select({
        id: s.courses.id,
        title: s.courses.title,
        code: s.courses.certCode,
        status: s.courses.status,
        lessons: count(s.lessons.id),
        videos: sql<number>`sum(case when ${s.lessons.kind}='video' then 1 else 0 end)`,
      })
      .from(s.courses)
      .leftJoin(s.modules, eq(s.modules.courseId, s.courses.id))
      .leftJoin(s.lessons, eq(s.lessons.moduleId, s.modules.id))
      .groupBy(s.courses.id)
      .orderBy(desc(s.courses.createdAt))
      .limit(6),
    db
      .select({
        id: s.examAttempts.id,
        name: s.user.name,
        title: s.exams.title,
        score: s.examAttempts.scaledScore,
        pass: s.examAttempts.passed,
      })
      .from(s.examAttempts)
      .innerJoin(s.user, eq(s.user.id, s.examAttempts.userId))
      .innerJoin(s.exams, eq(s.exams.id, s.examAttempts.examId))
      .where(eq(s.user.role, "student"))
      .orderBy(desc(s.examAttempts.startedAt))
      .limit(6),
    db.get<{ learners: number; questions: number; exams: number }>(
      sql`select (select count(*) from user where role='student') learners, (select count(*) from questions where status='live') questions, (select count(*) from exams where status='published') exams`,
    ),
  ]);
  return (
    <>
      <div className="shelf-title home-title">
        <h1>Course studio</h1>
      </div>
      <div className="studio-actions">
        {[
          {
            title: "Courses",
            text: "Organise lessons, import videos and publish your course.",
            pic: "pixel",
            link: "/studio/courses?new=1",
            label: "New course",
            tone: 0,
          },
          {
            title: "Exams",
            text: "Build a practice set or a timed mock from your question bank.",
            pic: "tempo",
            link: "/studio/exams?new=1",
            label: "New exam",
            tone: 2,
          },
        ].map(({ title, text, pic, link, label, tone }) => (
          <article className={"studio-task tone-" + tone} key={title}>
            <h2>{title}</h2>
            <p>{text}</p>
            <Link className="btn" href={link}>
              <Plus size={17} />
              {label}
            </Link>
            <img className="pal" alt="" src={"/friends/" + pic + ".webp"} />
          </article>
        ))}
      </div>
      <div className="worksplit">
        <div>
          <div className="main-head">
            <h2>Recent courses</h2>
            <Link href="/studio/courses">All courses</Link>
          </div>
          <div className="lined">
            {courses.map((c) => (
              <Link
                href={"/studio/courses/" + c.id}
                className="itemline"
                key={c.id}
              >
                <span className="tile">
                  <BookOpen />
                </span>
                <span>
                  <strong>{c.title}</strong>
                  <small>
                    {c.code} · {c.lessons} lessons · {c.videos} videos
                  </small>
                </span>
                <span
                  className={
                    "tag " + (c.status === "published" ? "ok" : "warn")
                  }
                >
                  {c.status}
                </span>
                <ChevronRight />
              </Link>
            ))}
            {!courses.length && (
              <p>
                Create a course, then import your lessons from a spreadsheet.
              </p>
            )}
          </div>
          <h2 className="subhead">Student attempts</h2>
          {recent.length ? (
            <div className="lined">
              {recent.map((r) => (
                <div className="itemline" key={r.id}>
                  <span>
                    <strong>{r.name}</strong>
                    <small>{r.title}</small>
                  </span>
                  <span className={"tag " + (r.pass ? "ok" : "")}>
                    {r.score === null ? "In progress" : `${r.score}/1000`}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mut">
              Scores will appear here when students take an exam.
            </p>
          )}
        </div>
        <div>
          <h2>Manage</h2>
          <div className="lined">
            {[
              {
                label: "Question bank",
                hint: `${tally?.questions || 0} live question${tally?.questions === 1 ? "" : "s"}`,
                path: "bank",
                Icon: LibraryBig,
              },
              {
                label: "Exams",
                hint: `${tally?.exams || 0} published`,
                path: "exams",
                Icon: FileCheck2,
              },
              {
                label: "People",
                hint: `${tally?.learners || 0} student${tally?.learners === 1 ? "" : "s"}`,
                path: "people",
                Icon: Users,
              },
            ].map(({ label, hint, path, Icon }) => (
              <Link href={"/studio/" + path} className="itemline" key={path}>
                <Icon />
                <span>
                  <strong>{label}</strong>
                  <small>{hint}</small>
                </span>
                <ChevronRight />
              </Link>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
