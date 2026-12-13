import { route } from "../_helpers";
import { addNote, deleteNote } from "@/services/learning";

export const POST = route(addNote);
export const DELETE = route(deleteNote);
