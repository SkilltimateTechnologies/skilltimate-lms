import { myCourses } from "@/services/courses";
import { requireUser } from "@/lib/session";
import CourseShelf from "@/components/CourseShelf";
import RedeemCode from "@/components/RedeemCode";
export const metadata = { title: "Courses" };
export default async function Courses() {
  const { user } = await requireUser();
  const courses = await myCourses(user);
  return (
    <div className="library-wrap">
      <CourseShelf courses={courses} />
      <div id="redeem">
        <RedeemCode />
      </div>
    </div>
  );
}
