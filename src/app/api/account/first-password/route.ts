import { route } from "../../_helpers";
import { finishSetup } from "@/services/student-passwords";
export const POST = route(finishSetup, {
  roles: ["student"],
  setupOnly: true,
  sensitive: true,
});
