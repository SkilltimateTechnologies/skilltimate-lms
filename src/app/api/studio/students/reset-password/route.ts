import { route } from "../../../_helpers";
import { resetStudentPassword } from "@/services/student-passwords";
export const POST = route(resetStudentPassword, {
  roles: ["admin"],
  sensitive: true,
});
