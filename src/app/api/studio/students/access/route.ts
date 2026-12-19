import { route } from "../../../_helpers";
import { setStudentAccess } from "@/services/student-access";
export const POST = route(setStudentAccess, {
  roles: ["admin"],
  sensitive: true,
});
