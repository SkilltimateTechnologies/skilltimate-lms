import { route } from "../../_helpers";
import { grantOptions, grantAccess } from "@/services/course-grants";
const staff = { roles: ["admin", "instructor"] };
export const GET = route(grantOptions, staff);
export const POST = route(grantAccess, staff);
