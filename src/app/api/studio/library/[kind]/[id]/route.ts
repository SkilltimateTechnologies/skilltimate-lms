import { route } from "../../../../_helpers";
import { libraryDetails, deleteEmpty } from "@/services/library";
const staff = { roles: ["admin", "instructor"] };
export const GET = route(
  (user, _, { kind, id }) => libraryDetails(user, kind, id),
  staff,
);
export const DELETE = route(
  (user, _, { kind, id }) => deleteEmpty(user, kind, id),
  staff,
);
