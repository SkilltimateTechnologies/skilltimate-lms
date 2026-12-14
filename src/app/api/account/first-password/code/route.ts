import { route } from "../../../_helpers";
import { requestSetupCode } from "@/services/setup-email";
export const POST = route(requestSetupCode, {
  roles: ["student"],
  setupOnly: true,
  sensitive: true,
});
