import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { AuthError } from "@/lib/session";
import type { Principal } from "@/lib/student-setup";
const { user, session, batches, batchMembers } = schema;

export { NOT_ELIGIBLE } from "@/lib/not-eligible";

// "LMS off" is Better Auth's banned flag: sign-in is refused and every session is removed.
// Courses, progress, notes, scores and the password stay as they are.
export async function setStudentAccess(
  actor: Principal,
  input: { userId?: unknown; batchId?: unknown; enabled?: unknown },
) {
  if (actor.role !== "admin") throw new AuthError("Forbidden", 403);
  const one = typeof input?.userId === "string" ? input.userId.trim() : "";
  const group = typeof input?.batchId === "string" ? input.batchId.trim() : "";
  if (typeof input?.enabled !== "boolean" || !one === !group)
    throw new AuthError("Choose a student or a batch, and on or off.", 422);
  const off = !input.enabled;
  if (one) {
    const [found] = await db
      .select({ id: user.id })
      .from(user)
      .where(and(eq(user.id, one), eq(user.role, "student")));
    if (!found) throw new AuthError("Student login not found.", 404);
  } else {
    const [found] = await db
      .select({ id: batches.id })
      .from(batches)
      .where(eq(batches.id, group));
    if (!found) throw new AuthError("Batch not found.", 404);
  }
  const target = one
    ? eq(user.id, one)
    : sql`${user.id} IN (SELECT ${batchMembers.userId} FROM ${batchMembers} WHERE ${batchMembers.batchId} = ${group})`;
  const students = and(target, eq(user.role, "student"));
  // Only accounts whose state really changes, so a double click or a retry applies once.
  const due = and(students, sql`coalesce(${user.banned}, 0) = ${off ? 0 : 1}`);
  // One round trip: the history rows are written from the accounts about to change, then the change.
  const [, changed] = await db.batch([
    db.run(
      sql`INSERT INTO activity_log (id, user_id, entity, entity_id, action, detail, created_at)
          SELECT lower(hex(randomblob(16))), ${actor.id}, 'student', ${user.id}, ${off ? "lms_disabled" : "lms_enabled"}, ${group || null}, ${Date.now()}
          FROM ${user} WHERE ${due}`,
    ),
    db
      .update(user)
      .set({
        banned: off,
        banReason: off ? "LMS turned off in Studio" : null,
        banExpires: null,
        updatedAt: new Date(),
      })
      .where(due),
    db
      .delete(session)
      .where(
        sql`${session.userId} IN (SELECT ${user.id} FROM ${user} WHERE ${and(students, eq(user.banned, true))})`,
      ),
  ]);
  return { changed: changed.rowsAffected };
}
