import Link from "next/link";
import {
  BookOpen,
  ChevronRight,
  FileCheck2,
  Play,
  NotebookPen,
  Check,
} from "lucide-react";
import { requireUser } from "@/lib/session";
import { myCourses } from "@/services/courses";
import RedeemCode from "@/components/RedeemCode";
export const metadata = { title: "My learning" };
export default async function Learn() {
  const { user } = await requireUser();
  const courses = await myCourses(user);
  const active = courses.find((c) => c.next);
  return (
    <>
      <div className="main-head">
        <h1>My learning</h1>
        <Link href="#redeem" className="btn ghost">
          Enter a code
        </Link>
      </div>
      {active?.next ? (
        <section className="feature aurora">
          <div>
            <h2>{active.next.title}</h2>
            <p>
              {active.course.title} · {active.completed} of{" "}
              {active.totalLessons} complete
            </p>
            <Link
              className="btn"
              href={`/learn/${active.course.slug}/${active.next.id}`}
            >
              <Play size={17} fill="currentColor" />
              {active.recent ? "Continue learning" : "Start learning"}
            </Link>
          </div>
          <div className="featurepic">
            <div>
              <Play />
            </div>
          </div>
        </section>
      ) : (
        <section className="panel">
          <h2>
            {courses.length
              ? "You’re up to date"
              : "Welcome, " + user.name.split(" ")[0]}
          </h2>
          <p>
            {courses.length
              ? "Revisit a lesson or practise with an exam."
              : "Redeem your course code below, or browse the catalog."}
          </p>
          <Link
            className="btn"
            href={courses.length ? "/learn/exams" : "/courses"}
          >
            {courses.length ? "See exams" : "Browse catalog"}
          </Link>
        </section>
      )}
      <div className="worksplit">
        <div>
          <h2>My courses</h2>
          <div className="lined">
            {courses.map(({ course: c, completed, totalLessons }) => (
              <Link key={c.id} href={`/learn/${c.slug}`} className="itemline">
                <span className="tile">
                  {completed === totalLessons && totalLessons > 0 ? (
                    <Check />
                  ) : (
                    <BookOpen />
                  )}
                </span>
                <span>
                  <strong>{c.title}</strong>
                  <small>
                    {c.certCode} · {completed} of {totalLessons} lessons
                    complete
                  </small>
                  <progress
                    value={completed}
                    max={totalLessons || 1}
                    aria-label="Completed lessons"
                  />
                </span>
                <ChevronRight />
              </Link>
            ))}
            {!courses.length && (
              <p className="mut">
                Courses appear here as soon as you get access.
              </p>
            )}
          </div>
        </div>
        <div>
          <h2>Study tools</h2>
          <div className="lined">
            <Link href="/learn/exams" className="itemline">
              <FileCheck2 />
              <span>
                <strong>Exams</strong>
                <small>Practice, timed mocks and scores</small>
              </span>
              <ChevronRight />
            </Link>
            <Link href="/learn/notes" className="itemline">
              <NotebookPen />
              <span>
                <strong>My notes</strong>
                <small>Find a note and return to its lesson</small>
              </span>
              <ChevronRight />
            </Link>
          </div>
        </div>
      </div>
      <div id="redeem">
        <RedeemCode />
      </div>
    </>
  );
}
