import { route } from "../../_helpers";
import { upsertLesson, deleteLesson, moveItem } from "@/services/studio";

const staff = { roles: ["admin", "instructor"] };
export const POST = route(upsertLesson, staff);
export const PATCH = route((user, body) => moveItem(user, "lesson", body), staff);
export const DELETE = route((user, body) => deleteLesson(user, body?.id), staff);

