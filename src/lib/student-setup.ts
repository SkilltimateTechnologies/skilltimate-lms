import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
export type Principal = { id: string; role?: string | null };
export async function needsSetup(user: Principal) {
  if (user.role !== "student") return false;
  return !(await db.query.studentPasswordSetup.findFirst({
    where: eq(schema.studentPasswordSetup.userId, user.id),
    columns: { userId: true },
  }));
}
