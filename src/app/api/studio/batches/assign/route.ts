import { route } from "../../../_helpers";
import { assignUnbatchedStudent } from "@/services/studio";
export const POST = route(assignUnbatchedStudent, {
  roles: ["admin", "instructor"],
});
