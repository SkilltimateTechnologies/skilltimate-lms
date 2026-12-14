import { discovery } from "@/services/course-interest";
import { myCourses } from "@/services/courses";
import { requireUser } from "@/lib/session";
import "../dashboard.css";
import CourseShelf from "@/components/CourseShelf";
export const metadata = { title: "Courses" };
export default async function Courses() {
  const { user } = await requireUser();
  const [courses, { courses: locked }] = await Promise.all([
    myCourses(user),
    discovery(user),
  ]);
  return (
    <div className="library-wrap">
      <CourseShelf courses={courses} locked={locked} />
    </div>
  );
}
