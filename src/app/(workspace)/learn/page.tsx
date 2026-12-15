import { examScheduleReady } from "@/services/exam-ready";
import Link from "next/link";
import {
  ChevronRight,
  CircleCheckBig,
  BookOpen,
  Bookmark,
  Compass,
} from "lucide-react";
import { requireUser } from "@/lib/session";
import { myCourses } from "@/services/courses";
import { playerStats } from "@/services/game";
import { listExamsForUser } from "@/services/exams";
import { CourseTile } from "@/components/CourseShelf";
import StudyWeek from "@/components/StudyWeek";
import ExamCards from "@/components/ExamCards";
import { courseSummary } from "@/lib/course-summary";
import { discovery } from "@/services/course-interest";
import CourseDiscovery from "@/components/CourseDiscovery";
import "./dashboard.css";
export const metadata = { title: "Home" };
export default async function Home() {
  const { user } = await requireUser();
  const [courses, stats, data, discover] = await Promise.all([
    myCourses(user),
    playerStats(user.id),
    user.role === "admin"
      ? examScheduleReady().then((ready) =>
          ready ? listExamsForUser(user) : null,
        )
      : null,
    discovery(user),
  ]);
  const counts = courseSummary(courses);
  const current = courses.find((i) => i.next) ?? courses[0];
  return (
    <div className="home-space">
      <div className="shelf-title home-title">
        <h1>Hi, {user.name.split(" ")[0]}!</h1>
        <Link href="/learn/courses">
          All courses <ChevronRight size={17} />
        </Link>
      </div>
      <dl className="learning-counts" aria-label="Course progress">
        <div className="tone-3">
          <dt>
            <CircleCheckBig />
            Courses finished
          </dt>
          <dd>{counts.finished}</dd>
        </div>
        <div className="tone-1">
          <dt>
            <BookOpen />
            In progress
          </dt>
          <dd>{counts.active}</dd>
        </div>
        <div className="tone-2">
          <dt>
            <Bookmark />
            Not started
          </dt>
          <dd>{counts.notStarted}</dd>
        </div>
        {user.role === "student" ? (
          <div className="tone-0">
            <dt>
              <a href="#discover">
                <Compass />
                New to you
              </a>
            </dt>
            <dd>{discover.courses.length}</dd>
          </div>
        ) : (
          <div className="tone-0">
            <dt>
              <Compass />
              Total courses
            </dt>
            <dd>{courses.length}</dd>
          </div>
        )}
      </dl>
      <div className="home-grid">
        {current ? (
          <CourseTile item={current} feature />
        ) : (
          <div className="empty-shelf">
            <h2>Ready for your first course?</h2>
            <p>
              Your courses will appear here when your instructor enrolls you.
            </p>
          </div>
        )}
        <StudyWeek stats={stats} />
      </div>
      {user.role === "student" && <CourseDiscovery {...discover} />}
      {data && (
        <>
          <div className="shelf-title home-sub">
            <h2>Exams</h2>
            <Link href="/learn/exams?view=preview">
              Preview exams <ChevronRight size={17} />
            </Link>
          </div>
          {data.exams.length ? (
            <ExamCards data={data} preview />
          ) : (
            <p>No exams are scheduled.</p>
          )}
        </>
      )}
    </div>
  );
}
