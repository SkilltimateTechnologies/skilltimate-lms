import { route } from "../../_helpers";
import { upsertModule, deleteModule, moveItem } from "@/services/studio";

const staff = { roles: ["admin", "instructor"] };
export const POST = route(upsertModule, staff);
export const PATCH = route((user, body) => moveItem(user, "module", body), staff);
export const DELETE = route((user, body) => deleteModule(user, body?.id), staff);

