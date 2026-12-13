import { route } from "../_helpers";
import { addNote, editNote, deleteNote } from "@/services/learning";

export const POST = route(addNote);
export const PATCH = route(editNote);
export const DELETE = route(deleteNote);
