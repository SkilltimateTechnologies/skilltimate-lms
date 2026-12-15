import { attemptRoute } from "../../_helpers";
import { examLobby } from "@/services/exams";
export const GET = attemptRoute((user) => examLobby(user));
