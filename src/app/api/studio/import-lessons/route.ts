import { route } from "../../_helpers";
import { importLessons } from "@/services/import-lessons";

export const POST = route(importLessons, { roles: ["admin", "instructor"] });
