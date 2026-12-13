import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { requireUser } from "@/lib/session";
import { myCourses } from "@/services/courses";
import { playerStats } from "@/services/game";
import { listExamsForUser } from "@/services/exams";
import { CourseTile } from "@/components/CourseShelf";
import StudyWeek from "@/components/StudyWeek";
import RedeemCode from "@/components/RedeemCode";
import ExamCards from "@/components/ExamCards";
export const metadata = { title: "Home" };
export default async function Home() {
  const { user } = await requireUser();
  const [courses, stats, data] = await Promise.all([
    myCourses(user),
    playerStats(user.id),
    listExamsForUser(user),
  ]);
  const current = courses.find((i) => i.next) ?? courses[0];
  return (
    <div className="home-space">
      <div className="shelf-title home-title">
        <h1>Hi, {user.name.split(" ")[0]}!</h1>
        <Link href="/learn/courses">
          All courses <ChevronRight size={17} />
        </Link>
      </div>
      <div className="home-grid">
        {current ? (
          <CourseTile item={current} feature />
        ) : (
          <div className="empty-shelf">
            <h2>Ready for your first course?</h2>
            <RedeemCode />
          </div>
        )}
        <StudyWeek stats={stats} />
      </div>
      <div className="shelf-title home-sub">
        <h2>Exams</h2>
        <Link href="/learn/exams">
          All exams <ChevronRight size={17} />
        </Link>
      </div>
      {data.exams.length ? (
        <ExamCards data={data} preview />
      ) : (
        <p>Your exams will appear here when your instructor publishes them.</p>
      )}
      {current && (
        <div id="redeem">
          <RedeemCode />
        </div>
      )}
    </div>
  );
}
