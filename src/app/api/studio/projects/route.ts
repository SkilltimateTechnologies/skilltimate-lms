import { route } from "../../_helpers";
import { saveProject, deleteProject } from "@/services/projects";
const staff = { roles: ["admin", "instructor"] };
export const POST = route(saveProject, staff);
export const DELETE = route(deleteProject, staff);
