import ReportBrand from "@/components/ReportBrand";
import { requireUser } from "@/lib/session";
import { myCourses } from "@/services/courses";
import { playerStats } from "@/services/game";
import StudyWeek from "@/components/StudyWeek";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
export const metadata = { title: "Progress" };
export default async function Progress() {
  const { user } = await requireUser();
  const [courses, stats] = await Promise.all([
    myCourses(user),
    playerStats(user.id),
  ]);
  return (
    <div className="home-space">
      <ReportBrand
        caption={`Progress report · ${user.name} · ${new Date().toLocaleDateString("en-GB")}`}
      />
      <h1>My progress</h1>
      <div className="home-grid progress-layout">
        <section className="page-block">
          <h2>Course progress</h2>
          {courses.map(({ course, completed, totalLessons }) => (
            <Link
              className="prog-line"
              href={"/learn/" + course.slug}
              key={course.id}
              prefetch={false}
            >
              <span>
                {course.title}
                <small>
                  {completed} of {totalLessons} lessons complete
                </small>
                <progress
                  max={totalLessons || 1}
                  value={completed}
                  aria-label={course.title}
                />
              </span>
              <ChevronRight />
            </Link>
          ))}
          {!courses.length && (
            <p>No courses yet. Ask your instructor to enroll you.</p>
          )}
          <h2>Exam results</h2>
          <Link
            className="prog-line"
            href={
              user.role === "admin" ? "/learn/exams#reports" : "/learn/exams"
            }
          >
            <span>
              {stats.attemptsDone} submitted · {stats.passes} passed
              <small>
                {user.role === "admin"
                  ? "View exams and score reports"
                  : "Get the desktop app for score reports"}
              </small>
            </span>
            <ChevronRight />
          </Link>
        </section>
        <div>
          <StudyWeek stats={stats} detail />
          <p className="xp-key">
            Earn 10 XP per completed lesson, 20 XP per submitted exam and 30
            extra XP for passing.
          </p>
        </div>
      </div>
    </div>
  );
}
