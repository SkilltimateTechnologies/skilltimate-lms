import { route } from "../_helpers";
import { requestInfo } from "@/services/course-interest";
export const POST = route((user, body) => requestInfo(user, body?.courseId), {
  roles: ["student"],
});
