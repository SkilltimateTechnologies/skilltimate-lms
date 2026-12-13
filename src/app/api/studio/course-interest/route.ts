import { route } from "../../_helpers";
import { markContacted } from "@/services/course-interest";
export const POST = route((user, body) => markContacted(user, body?.id), {
  roles: ["admin", "instructor"],
});
