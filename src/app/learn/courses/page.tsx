import { myCourses } from "@/services/courses";
import { requireUser } from "@/lib/session";
import CourseShelf from "@/components/CourseShelf";
export const metadata = { title: "Courses" };
export default async function Courses() {
  const { user } = await requireUser();
  const courses = await myCourses(user);
  return (
    <div className="library-wrap">
      <CourseShelf courses={courses} />
    </div>
  );
}
