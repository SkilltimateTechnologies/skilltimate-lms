import { route } from "../../_helpers";
import { personalEmail } from "@/services/setup-email";
export const POST = route(personalEmail, {
  roles: ["student"],
  sensitive: true,
});
