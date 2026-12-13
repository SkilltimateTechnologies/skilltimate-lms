import { route } from "../../_helpers";
import { createBatch, updateBatch } from "@/services/studio";
const staff = { roles: ["admin", "instructor"] };
export const POST = route(createBatch, staff);
export const PATCH = route(updateBatch, staff);
